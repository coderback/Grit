import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { rankOf } from './food-record';
import { searchKey, searchTextOf } from './food-text';
import { close } from './label-checks';
import { FoodQualityService } from './food-quality.service';

/**
 * Finding and merging duplicate products (Phase 8.2): the same product
 * entered twice, with different barcodes (pack sizes, regional codes) or
 * from different sources. Only branded products are compared; generic
 * foods from different national tables are measured separately and kept
 * apart on purpose.
 *
 * Name and brand matching plus nutrient similarity score each pair. Close
 * matches (same brand and name, nearly the same values) are merged
 * straight away; likely ones are queued for review (see FoodReviewController).
 * A merge keeps every barcode, name, source, log and favourite.
 */

export interface DuplicateCandidate {
  id: string;
  name: string;
  brand: string | null;
  /** Trigram similarity of the two names, 0–1 */
  nameSim: number;
  kcal: number | null;
  p: number | null;
  c: number | null;
  f: number | null;
}

export type DuplicateVerdict =
  | { action: 'merge'; score: number }
  | { action: 'review'; score: number }
  | null;

// A pair scoring at least this is queued for review
export const REVIEW_SCORE = 0.75;
// The most similar names looked at per food
const CANDIDATES = 20;

const brandKey = (b: string | null) => (b ? searchKey(b) : '');

/**
 * How alike two products are. Null when they can't be the same product:
 * different brands, or values too far apart to be one label.
 */
export function duplicateVerdict(
  a: Omit<DuplicateCandidate, 'nameSim'>,
  b: DuplicateCandidate,
): DuplicateVerdict {
  const ba = brandKey(a.brand);
  const bb = brandKey(b.brand);
  // "Tesco" and "Tesco Finest" may be one brand; "Heinz" and "Tesco" aren't
  if (ba && bb && !ba.includes(bb) && !bb.includes(ba)) return null;

  const values = [
    [a.kcal, b.kcal, 5],
    [a.p, b.p, 1],
    [a.c, b.c, 1],
    [a.f, b.f, 1],
  ] as const;
  if (values.some(([x, y]) => x == null || y == null)) return null;
  const pairs = values as unknown as [number, number, number][];
  const near = pairs.every(([x, y], i) => close(x, y, 0.15, i === 0 ? 15 : 3));
  if (!near) return null;

  const closeness =
    1 -
    pairs.reduce(
      (t, [x, y, floor]) =>
        t + Math.min(1, Math.abs(x - y) / Math.max(x, y, floor * 4)),
      0,
    ) /
      pairs.length;
  const score = Math.round((0.6 * b.nameSim + 0.4 * closeness) * 1000) / 1000;

  const sameName = searchKey(a.name) === searchKey(b.name);
  const tight = pairs.every(([x, y, floor]) => close(x, y, 0.05, floor));
  if (ba && ba === bb && sameName && tight) return { action: 'merge', score };
  return score >= REVIEW_SCORE ? { action: 'review', score } : null;
}

interface FoodForMerge {
  id: string;
  source: string;
  kind: string;
  verified: boolean;
  quality: number;
  popularity: number;
}

/** Which of two foods a merge keeps: the better source, then the more trusted. */
export function keeperOf<T extends FoodForMerge>(a: T, b: T): [T, T] {
  const order = (x: T) => [
    rankOf(x.source, x.kind),
    Number(x.verified),
    x.quality,
    x.popularity,
  ];
  const oa = order(a);
  const ob = order(b);
  for (let i = 0; i < oa.length; i++) {
    if (oa[i] !== ob[i]) return oa[i] > ob[i] ? [a, b] : [b, a];
  }
  return a.id < b.id ? [a, b] : [b, a];
}

const NUTRIENT_PIVOT = Prisma.sql`
  (SELECT amount FROM food_nutrients WHERE "foodId" = o.id AND nutrient = 'kcal') AS kcal,
  (SELECT amount FROM food_nutrients WHERE "foodId" = o.id AND nutrient = 'protein_g') AS p,
  (SELECT amount FROM food_nutrients WHERE "foodId" = o.id AND nutrient = 'carbs_g') AS c,
  (SELECT amount FROM food_nutrients WHERE "foodId" = o.id AND nutrient = 'fat_g') AS f`;

@Injectable()
export class FoodDuplicatesService {
  private readonly logger = new Logger(FoodDuplicatesService.name);

  constructor(
    private prisma: PrismaService,
    private quality: FoodQualityService,
  ) {}

  /**
   * Compares one product with similar ones: merges a close match, or queues
   * likely ones for review. Returns the id the food now has (another
   * food's, if it was merged into it).
   */
  async check(foodId: string): Promise<string> {
    const [food] = await this.prisma.$queryRaw<
      (Omit<DuplicateCandidate, 'nameSim'> & {
        searchText: string;
        kind: string;
        status: string;
      })[]
    >`SELECT o.id, o.name, o.brand, o."searchText", o.kind, o.status, ${NUTRIENT_PIVOT}
      FROM foods o WHERE o.id = ${foodId}`;
    if (!food || food.kind !== 'branded' || food.status !== 'active') {
      return foodId;
    }

    const candidates = await this.prisma.$queryRaw<DuplicateCandidate[]>`
      SELECT o.id, o.name, o.brand,
        extensions.similarity(lower(o.name), lower(${food.name}))::float8 AS "nameSim",
        ${NUTRIENT_PIVOT}
      FROM foods o
      WHERE o."searchText" OPERATOR(extensions.%) ${food.searchText}
        AND o.id <> ${food.id} AND o.kind = 'branded' AND o.status = 'active'
      ORDER BY "nameSim" DESC, o.id
      LIMIT ${CANDIDATES}`;

    for (const other of candidates) {
      const verdict = duplicateVerdict(food, other);
      if (!verdict) continue;
      const [foodIdA, otherIdB] =
        food.id < other.id ? [food.id, other.id] : [other.id, food.id];
      const known = await this.prisma.foodDuplicate.findUnique({
        where: { foodId_otherId: { foodId: foodIdA, otherId: otherIdB } },
      });
      // A reviewer already said they're different
      if (known?.status === 'distinct') continue;
      if (verdict.action === 'merge') {
        return this.merge(food.id, other.id);
      }
      await this.prisma.foodDuplicate.upsert({
        where: { foodId_otherId: { foodId: foodIdA, otherId: otherIdB } },
        create: { foodId: foodIdA, otherId: otherIdB, score: verdict.score },
        update: { score: verdict.score },
      });
    }
    return foodId;
  }

  /**
   * Checks branded products added or changed since `since`, at most `cap`
   * of them (a full import is checked over several nights).
   */
  async scan(since: Date, cap = 5000) {
    const foods = await this.prisma.food.findMany({
      where: { kind: 'branded', status: 'active', updatedAt: { gte: since } },
      orderBy: { updatedAt: 'desc' },
      select: { id: true },
      take: cap,
    });
    let merged = 0;
    const gone = new Set<string>();
    for (const { id } of foods) {
      if (gone.has(id)) continue;
      try {
        const now = await this.check(id);
        if (now !== id) {
          merged++;
          gone.add(id);
        }
      } catch (err) {
        this.logger.warn(`Duplicate check of ${id} failed: ${String(err)}`);
      }
    }
    this.logger.log(
      `Duplicates: checked ${foods.length} foods, merged ${merged}`,
    );
    return { checked: foods.length, merged };
  }

  /**
   * Makes two foods one. The better one (see keeperOf) keeps its values and
   * gains the other's barcodes, names, servings, sources, logs, favourites,
   * Smart log memories, readings and reports. Returns the kept id.
   */
  async merge(aId: string, bId: string): Promise<string> {
    const keptId = await this.prisma.$transaction(async (tx) => {
      const foods = await tx.food.findMany({
        where: { id: { in: [aId, bId] } },
      });
      if (foods.length < 2) return foods[0]?.id ?? aId;
      const [keep, gone] = keeperOf(foods[0], foods[1]);
      const k = keep.id;
      const g = gone.id;

      await tx.$executeRaw`UPDATE food_barcodes SET "foodId" = ${k} WHERE "foodId" = ${g}`;
      await tx.$executeRaw`UPDATE food_sources SET "foodId" = ${k} WHERE "foodId" = ${g}`;
      await tx.$executeRaw`UPDATE food_logs SET "foodId" = ${k} WHERE "foodId" = ${g}`;
      await tx.$executeRaw`UPDATE food_memories SET "foodId" = ${k} WHERE "foodId" = ${g}`;
      await tx.$executeRaw`UPDATE favorite_foods SET "foodId" = ${k} WHERE "foodId" = ${g}`;
      await tx.$executeRaw`UPDATE food_submissions SET "foodId" = ${k} WHERE "foodId" = ${g}`;
      // One report per user and food: a user who reported both keeps one
      await tx.$executeRaw`
        UPDATE food_reports r SET "foodId" = ${k}
        WHERE r."foodId" = ${g} AND NOT EXISTS (
          SELECT 1 FROM food_reports x WHERE x."foodId" = ${k} AND x."userId" = r."userId")`;
      await tx.$executeRaw`
        INSERT INTO food_names (id, "foodId", name, lang)
        SELECT gen_random_uuid()::text, ${k}, name, lang FROM food_names WHERE "foodId" = ${g}
        ON CONFLICT ("foodId", lang, name) DO NOTHING`;
      // The other product's name stays findable ("und": language unknown)
      if (searchKey(gone.name) !== searchKey(keep.name)) {
        await tx.$executeRaw`
          INSERT INTO food_names (id, "foodId", name, lang)
          VALUES (gen_random_uuid()::text, ${k}, ${gone.name}, 'und')
          ON CONFLICT ("foodId", lang, name) DO NOTHING`;
      }
      await tx.$executeRaw`
        INSERT INTO food_servings (id, "foodId", label, grams, typical)
        SELECT gen_random_uuid()::text, ${k}, label, grams, false
        FROM food_servings WHERE "foodId" = ${g}
        ON CONFLICT ("foodId", label) DO NOTHING`;

      const names = await tx.foodName.findMany({
        where: { foodId: k },
        select: { name: true },
        orderBy: { name: 'asc' },
      });
      const searchText = searchTextOf(
        keep.name,
        keep.brand,
        names.map((n) => n.name),
      );
      await tx.food.update({
        where: { id: k },
        data: {
          searchText,
          coreText: keep.coreText || gone.coreText ? searchText : null,
          popularity: keep.popularity + gone.popularity,
          countries: [
            ...new Set([...keep.countries, ...gone.countries]),
          ].sort(),
          ingredients: keep.ingredients ?? gone.ingredients,
          imageUrl: keep.imageUrl ?? gone.imageUrl,
          addedById: keep.addedById ?? gone.addedById,
        },
      });
      await tx.food.delete({ where: { id: g } });
      this.logger.log(`Merged food ${g} into ${k}`);
      return k;
    });
    await this.quality.refresh([keptId]);
    return keptId;
  }
}
