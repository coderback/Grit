import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { cleanRecord, round4, type FoodRecord } from './food-record';
import { barcodeCandidates, searchKey } from './food-text';
import { foodFit, foodQuery, type Fit, type Reading } from './food-match';
import { otherNamesOf, synonymsOf } from './synonyms';
import type { NormalizedFood } from './food.types';
import { estimateMicronutrients } from './micronutrients';
import {
  isNutrientCode,
  type NutrientBasis,
  type NutrientCode,
  type NutrientSnapshot,
  type NutrientValues,
} from './nutrients';

/**
 * GRIT's own food database (Phase 7): search, barcodes, single foods, saving
 * products found live, and the nutrients of a logged amount.
 *
 * Search is trigram-indexed substring matching on `foods.searchText` (each
 * query word must appear), ranked by: the user's own foods, foods from
 * their country, how closely the name matches (whole words first), quality
 * and popularity. When
 * the words don't all match (a typo, a different word order), it falls back
 * to trigram word similarity.
 */

export const MIN_QUERY_LENGTH = 3;
const SEARCH_LIMIT = 25;
// Foods the database proposes by spelling, for the matcher to put in order
const CANDIDATES = 150;
// How long a search may take before it gives up (the app then sees fewer results)
const SEARCH_TIMEOUT_MS = 2500;
// Below this, the typo-tolerant search runs too
const ENOUGH_RESULTS = 5;
// Products outside the core considered per search: enough to find a brand,
// few enough to rank in a few milliseconds
const PRODUCT_SAMPLE = 3000;
// How alike (0 to 1) letters must be for a misspelt word to find foods; the
// ones that share no word with it are then dropped
const FUZZY_THRESHOLD = 0.4;
// How much a food's contents count against its name, when the AI read some
const GAP_WEIGHT = 0.45;
// How many personal foods (from Smart log's memory) lead the results
const MEMORY_RESULTS = 3;
// The most remembered foods looked through for them
const MEMORY_CANDIDATES = 500;
// Foods logged this recently count as the user's own
const MINE_DAYS = 180;

const MACRO_CODES: NutrientCode[] = [
  'kcal',
  'protein_g',
  'carbs_g',
  'fat_g',
  'caffeine_mg',
  'alcohol_g',
];

const FOOD_PARTS = {
  servings: true,
  nutrients: true,
  barcodes: { take: 1, orderBy: { code: 'asc' } },
} satisfies Prisma.FoodInclude;

type FoodWithParts = Prisma.FoodGetPayload<{ include: typeof FOOD_PARTS }>;

interface SearchRow {
  id: string;
  mine: boolean;
  local: boolean;
  name: string;
  brand: string | null;
  names: string[];
  kind: string;
  verified: boolean;
  quality: number;
  popularity: number;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

export interface FoundFood {
  food: NormalizedFood;
  fit: Fit;
}

export interface SearchOptions {
  userId?: string;
  /** ISO 3166-1 alpha-2, any case */
  country?: string;
  /** Only these kinds of food */
  kinds?: string[];
  limit?: number;
  /** What the AI read for it, so foods with other contents rank lower */
  reading?: Reading;
}

/**
 * Words to match: plurals reduced to a stem that the singular also
 * contains ("eggs" → "egg", "tomatoes" → "tomato", "berries" → "berr").
 * Words under 3 letters can't use the trigram index and are left to the
 * ranking.
 */
export function queryWords(key: string): string[] {
  const stem = (w: string) => {
    if (w.length <= 3) return w;
    if (w.endsWith('ies')) return w.slice(0, -3);
    if (w.endsWith('oes')) return w.slice(0, -2);
    if (/(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
    if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
    return w;
  };
  const words = key
    .split(' ')
    .map(stem)
    .filter((w) => w.length >= 3);
  return [...new Set(words)].slice(0, 6);
}

const likePattern = (w: string) => `%${w.replace(/[\\%_]/g, '\\$&')}%`;

/** A query word and its synonyms (see synonyms.ts). */
export function wordForms(word: string): string[] {
  return [word, ...synonymsOf(word)];
}

@Injectable()
export class FoodDbService {
  private readonly logger = new Logger(FoodDbService.name);

  constructor(private prisma: PrismaService) {}

  // ── Search ────────────────────────────────────────────────────────────────

  async search(query: string, opts: SearchOptions = {}) {
    const key = searchKey(query);
    if (key.length < MIN_QUERY_LENGTH) return [];
    const limit = opts.limit ?? SEARCH_LIMIT;
    const results = (await this.find(query, opts)).map((f) => f.food);
    if (opts.userId && !opts.kinds) {
      const memories = await this.memories(opts.userId, queryWords(key), key);
      return [...memories, ...results].slice(0, limit);
    }
    return results;
  }

  /** The best foods for some words, best first, and how well each fits. */
  async find(query: string, opts: SearchOptions = {}): Promise<FoundFood[]> {
    const limit = opts.limit ?? SEARCH_LIMIT;
    const country = opts.country?.toLowerCase() ?? '';
    const key = searchKey(query);
    const texts = [key, ...otherNamesOf(key, country)];
    const byId = new Map<string, SearchRow>();
    // Found by similar letters alone
    const lookalikes = new Set<string>();
    const add = (rows: SearchRow[]) => {
      for (const r of rows) if (!byId.has(r.id)) byId.set(r.id, r);
    };

    // A ranking query that fails or runs out of time leaves fewer results,
    // never none: the exact matches and the user's memories still come back
    try {
      const found = await Promise.all(
        texts.map((t) => this.rank(t, queryWords(t), country, opts)),
      );
      found.forEach(add);
    } catch (err) {
      this.logger.warn(`Food search failed: ${String(err)}`);
    }
    if (byId.size < ENOUGH_RESULTS) {
      try {
        // All the words but one ("Victoria sponge cake"), and near misses
        const words = queryWords(key);
        // "Scone with jam and cream" is at least a scone
        const main = key.split(/ with | and /)[0];
        const [alike, ...others] = await Promise.all([
          this.rank(key, null, country, opts),
          ...(main !== key
            ? [this.rank(main, queryWords(main), country, opts)]
            : []),
          ...(words.length > 1
            ? [this.rank(key, words, country, opts, true)]
            : []),
        ]);
        others.forEach(add);
        for (const r of alike) if (!byId.has(r.id)) lookalikes.add(r.id);
        add(alike);
      } catch (err) {
        this.logger.warn(`Fuzzy food search failed: ${String(err)}`);
      }
    }
    const ranked = inOrder(
      [query, ...texts.slice(1)],
      [...byId.values()],
      opts.reading,
    )
      .filter(({ row, fit }) => fit.related || !lookalikes.has(row.id))
      .slice(0, limit * 2);

    const foods = await this.prisma.food.findMany({
      where: { id: { in: ranked.map((r) => r.row.id) } },
      include: {
        servings: true,
        nutrients: { where: { nutrient: { in: MACRO_CODES } } },
        barcodes: { take: 1, orderBy: { code: 'asc' } },
      },
    });
    const loaded = new Map(foods.map((f) => [f.id, f]));

    // The same food from two national tables reads the same: keep the better one
    const seenNames = new Set<string>();
    const results: FoundFood[] = [];
    for (const { row, fit } of ranked) {
      const food = loaded.get(row.id);
      if (!food) continue;
      const nameKey = `${searchKey(food.name)}|${searchKey(food.brand ?? '')}`;
      if (seenNames.has(nameKey)) continue;
      seenNames.add(nameKey);
      results.push({
        food: { ...toNormalized(food, false), mine: row.mine },
        fit,
      });
    }
    return results.slice(0, limit);
  }

  /**
   * The foods whose names are closest in spelling, for inOrder() to rank.
   * With `words`, every word must appear in the food's search text (fast,
   * index-backed), or all but one with `allButOne`; without, trigram word
   * similarity finds near misses.
   */
  private async rank(
    key: string,
    words: string[] | null,
    country: string,
    opts: SearchOptions,
    allButOne = false,
  ): Promise<SearchRow[]> {
    // Each word, or another word for the same food ("yoghurt" or "yogurt");
    // without words, trigram word similarity (typos, word order)
    const matchOn = (column: Prisma.Sql) => {
      if (!words?.length) {
        return Prisma.sql`${key} OPERATOR(extensions.<%) ${column}`;
      }
      const each = words.map(
        (w) =>
          Prisma.sql`(${Prisma.join(
            wordForms(w).map(
              (form) => Prisma.sql`${column} LIKE ${likePattern(form)}`,
            ),
            ' OR ',
          )})`,
      );
      if (!allButOne) return Prisma.join(each, ' AND ');
      const without = each.map(
        (_, left) =>
          Prisma.sql`(${Prisma.join(
            each.filter((_, i) => i !== left),
            ' AND ',
          )})`,
      );
      return Prisma.sql`(${Prisma.join(without, ' OR ')})`;
    };
    const core = matchOn(Prisma.sql`f."coreText"`);
    const all = matchOn(Prisma.sql`f."searchText"`);
    // Foods held for review (repeated reports) or removed by a reviewer
    // aren't searchable
    const kinds = opts.kinds?.length
      ? Prisma.sql`AND f.status = 'active' AND f.kind IN (${Prisma.join(opts.kinds)})`
      : Prisma.sql`AND f.status = 'active'`;
    const mine = opts.userId
      ? Prisma.sql`
          SELECT "foodId" FROM food_logs
          WHERE "userId" = ${opts.userId} AND "foodId" IS NOT NULL
            AND "loggedAt" > ${new Date(Date.now() - MINE_DAYS * 86_400_000)}
          UNION SELECT "foodId" FROM food_memories
          WHERE "userId" = ${opts.userId} AND "foodId" IS NOT NULL
          UNION SELECT "foodId" FROM favorite_foods
          WHERE "userId" = ${opts.userId} AND "foodId" IS NOT NULL`
      : Prisma.sql`SELECT NULL::text AS "foodId" WHERE false`;

    // Candidates: every matching core food (generic foods, dishes, and
    // products GRIT users have logged or scanned), the user's own foods,
    // and a sample of the other products. A common word matches hundreds
    // of thousands of products, and ranking them all is too slow
    const sql = Prisma.sql`
      WITH mine AS (${mine}),
      cand AS (
        SELECT f.id FROM foods f WHERE ${core} ${kinds}
        UNION
        SELECT f.id FROM mine m JOIN foods f ON f.id = m."foodId"
        WHERE ${all} ${kinds}
        UNION
        (SELECT f.id FROM foods f WHERE ${all} ${kinds} LIMIT ${PRODUCT_SAMPLE})
      ),
      scored AS (
        SELECT h.id,
          h.id IN (SELECT "foodId" FROM mine) AS mine,
          extensions.word_similarity(${key}, h."searchText") AS wsim,
          -- The search text joins every name ("chocolate croissant … pain
          -- au chocolat"), so a food also scores on each name of its own
          GREATEST(
            extensions.similarity(${key}, h."searchText"),
            (SELECT max(extensions.similarity(${key}, lower(n.name)))
             FROM food_names n WHERE n."foodId" = h.id)
          ) AS sim,
          (h."searchText" LIKE ${key + '%'} OR EXISTS (
            SELECT 1 FROM food_names n
            WHERE n."foodId" = h.id AND lower(n.name) LIKE ${key + '%'}
          )) AS prefix,
          -- The query as whole words ("ila" in "obe ila", not in "tequila";
          -- "pap" itself, not "papaya")
          (' ' || h."searchText" || ' ') LIKE ${'% ' + key.replace(/[\\%_]/g, '\\$&') + ' %'} AS word,
          ${country} = ANY(h.countries) AS local,
          h.kind, h.quality, h.popularity, h.verified,
          lower(h.name) AS name, lower(coalesce(h.brand, '')) AS brand
        FROM cand c JOIN foods h ON h.id = c.id
      ),
      ranked AS (
        SELECT id, mine, local, name, brand,
          ((CASE WHEN mine THEN 1.0 ELSE 0 END)
           + (CASE WHEN local THEN 0.25 ELSE 0 END)
           + 0.5 * sim + 0.2 * wsim
           + (CASE WHEN prefix THEN 0.3 ELSE 0 END)
           + (CASE WHEN word THEN 0.2 ELSE 0 END)
           + (CASE WHEN kind = 'generic' THEN 0.05 ELSE 0 END)
           + (CASE WHEN verified THEN 0.2 ELSE 0 END)
           + 0.5 * quality
           + 0.1 * least(1.0, ln(1 + popularity) / ln(101))) AS score
        FROM scored
      ),
      -- One food per name and brand before the limit: dozens of products
      -- called "Baguette" would otherwise fill it, and the national
      -- table's baguette would never be seen
      best AS (
        SELECT DISTINCT ON (name, brand) id, mine, local, score
        FROM ranked
        ORDER BY name, brand, score DESC, id
      ),
      top AS (SELECT * FROM best ORDER BY score DESC, id LIMIT ${CANDIDATES})
      SELECT t.id, t.mine, coalesce(t.local, false) AS local,
        f.name, f.brand, f.kind, f.verified, f.quality, f.popularity,
        ARRAY(SELECT n.name FROM food_names n WHERE n."foodId" = f.id) AS names,
        (SELECT amount FROM food_nutrients WHERE "foodId" = f.id AND nutrient = 'kcal') AS kcal,
        (SELECT amount FROM food_nutrients WHERE "foodId" = f.id AND nutrient = 'protein_g') AS protein,
        (SELECT amount FROM food_nutrients WHERE "foodId" = f.id AND nutrient = 'carbs_g') AS carbs,
        (SELECT amount FROM food_nutrients WHERE "foodId" = f.id AND nutrient = 'fat_g') AS fat
      FROM top t JOIN foods f ON f.id = t.id
      ORDER BY t.score DESC, t.id`;

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('statement_timeout', ${String(SEARCH_TIMEOUT_MS)}, true),
        set_config('pg_trgm.word_similarity_threshold', ${String(FUZZY_THRESHOLD)}, true)`;
      return tx.$queryRaw<SearchRow[]>(sql);
    });
  }

  /** The user's own remembered foods (Smart log) that match, without a database food. */
  private async memories(userId: string, words: string[], key: string) {
    const terms = words.length ? words : [key];
    // Matched on the name the same way foods are (accents dropped, plurals
    // stemmed); the stored memory key is normalised differently
    const candidates = await this.prisma.foodMemory.findMany({
      where: { userId, foodId: null },
      orderBy: [{ uses: 'desc' }, { updatedAt: 'desc' }],
      take: MEMORY_CANDIDATES,
    });
    const memories = candidates
      .filter((m) => {
        const name = searchKey(m.name);
        return terms.every((w) => wordForms(w).some((f) => name.includes(f)));
      })
      .slice(0, MEMORY_RESULTS);
    return memories.map((m): NormalizedFood => ({
      offId: `memory:${m.id}`,
      name: m.name,
      brand: null,
      barcode: null,
      calories: m.kcalPer100g,
      proteinG: m.proteinPer100g,
      carbsG: m.carbsPer100g,
      fatG: m.fatPer100g,
      servingQty: Math.round(m.usualGrams),
      servingUnit: 'g',
      imageUrl: null,
      ...(m.caffeinePer100g != null ? { caffeineMg: m.caffeinePer100g } : {}),
      ...(m.alcoholPer100g != null ? { alcoholG: m.alcoholPer100g } : {}),
      kind: 'user',
      source: 'memory',
      servings: [
        { label: 'your usual', grams: Math.round(m.usualGrams), typical: true },
      ],
      mine: true,
    }));
  }

  // ── Single foods ──────────────────────────────────────────────────────────

  async byId(id: string) {
    const food = await this.prisma.food.findUnique({
      where: { id },
      include: FOOD_PARTS,
    });
    return food ? toNormalized(food, true) : null;
  }

  /**
   * A scanned code, as written or (for 8 digits) as an expanded UPC-E. A
   * food held for review is still found, marked `underReview`; one a
   * reviewer removed isn't.
   */
  async byBarcode(code: string) {
    const codes = barcodeCandidates(code);
    if (!codes.length) return null;
    const hits = await this.prisma.foodBarcode.findMany({
      where: { code: { in: codes }, food: { status: { not: 'removed' } } },
      include: { food: { include: FOOD_PARTS } },
    });
    // The code as written wins over the UPC-E reading
    const hit = codes.map((c) => hits.find((h) => h.code === c)).find(Boolean);
    return hit ? toNormalized(hit.food, true) : null;
  }

  /** The id of the database food with this barcode, if any. */
  async idForBarcode(code: string | null | undefined) {
    const codes = barcodeCandidates(code);
    if (!codes.length) return null;
    const hits = await this.prisma.foodBarcode.findMany({
      where: { code: { in: codes } },
      select: { code: true, foodId: true },
    });
    return (
      codes.map((c) => hits.find((h) => h.code === c)).find(Boolean)?.foodId ??
      null
    );
  }

  async exists(id: string) {
    const food = await this.prisma.food.findUnique({
      where: { id },
      select: { id: true },
    });
    return !!food;
  }

  /**
   * Saves a food found outside the database (a barcode looked up live, or a
   * product a user added), so the next lookup is local. Returns null when
   * it isn't worth keeping (no name or calories). If another request saved
   * it first, returns that.
   */
  async saveRecord(record: FoodRecord, opts: { addedById?: string } = {}) {
    const clean = cleanRecord(record);
    if (!clean) return null;
    const existing = clean.barcodes.length
      ? await this.prisma.foodBarcode.findFirst({
          where: { code: { in: clean.barcodes } },
          select: { foodId: true, food: { select: { status: true } } },
        })
      : null;
    // A reviewer removed the food with this barcode: it isn't brought back
    if (existing?.food.status === 'removed') return null;
    if (existing) return this.byId(existing.foodId);

    try {
      await this.prisma.food.create({
        data: {
          id: clean.id,
          name: clean.name,
          brand: clean.brand,
          kind: clean.kind,
          category: clean.category,
          ingredients: clean.ingredients,
          countries: clean.countries,
          quality: clean.quality,
          sourceQuality: clean.quality,
          verified: clean.verified,
          source: clean.source,
          searchText: clean.searchText,
          // A product someone scanned is one people have: always searchable
          coreText: clean.searchText,
          imageUrl: clean.imageUrl,
          addedById: opts.addedById,
          barcodes: { create: clean.barcodes.map((code) => ({ code })) },
          servings: { create: clean.servings },
          nutrients: {
            create: nutrientRows(clean),
          },
          names: { create: clean.names },
          sources: {
            create: {
              id: `${clean.source}:${clean.externalId}`,
              source: clean.source,
              externalId: clean.externalId,
              fetchedAt: clean.fetchedAt,
            },
          },
        },
      });
    } catch (err) {
      // Saved by a parallel request, or by the importer, in the meantime
      if (
        !(err instanceof Prisma.PrismaClientKnownRequestError) ||
        err.code !== 'P2002'
      ) {
        throw err;
      }
      const again = clean.barcodes.length
        ? await this.prisma.foodBarcode.findFirst({
            where: { code: { in: clean.barcodes } },
            select: { foodId: true },
          })
        : null;
      return this.byId(again?.foodId ?? clean.id);
    }
    return this.byId(clean.id);
  }

  // ── Nutrients of an eaten amount ──────────────────────────────────────────

  /**
   * A logged amount's nutrients: measured and label values, and estimates
   * with their range for what a label leaves out. Null when it has none.
   */
  async snapshot(
    foodId: string,
    grams: number,
  ): Promise<NutrientSnapshot | null> {
    if (!(grams > 0)) return null;
    const rows = await this.prisma.foodNutrient.findMany({
      where: { foodId },
      select: {
        nutrient: true,
        amount: true,
        basis: true,
        low: true,
        high: true,
      },
    });
    const eaten = (per100: number) => round4((per100 * grams) / 100);
    const out: NutrientSnapshot = {};
    for (const r of rows) {
      if (!isNutrientCode(r.nutrient)) continue;
      out[r.nutrient] = {
        amount: eaten(r.amount),
        basis: r.basis as NutrientBasis,
        ...(r.basis === 'estimated'
          ? { low: eaten(r.low ?? r.amount), high: eaten(r.high ?? r.amount) }
          : {}),
      };
    }
    return Object.keys(out).length ? out : null;
  }

  /** Counts a log toward a food's popularity, which search ranking uses. */
  async countLog(foodId: string) {
    // Logged foods join the core, which every search covers in full
    await this.prisma
      .$executeRaw`UPDATE foods SET popularity = popularity + 1, "coreText" = "searchText" WHERE id = ${foodId}`.catch(
      (err: unknown) =>
        this.logger.warn(`Couldn't count a log for ${foodId}: ${String(err)}`),
    );
  }
}

/**
 * What a product's nutrient rows hold: its own values, and estimates for the
 * vitamins and minerals its label leaves out.
 */
export function nutrientRows(food: {
  name: string;
  kind: string;
  ingredients: string | null;
  nutrients: NutrientValues;
  basis: NutrientBasis;
}) {
  const known = Object.entries(food.nutrients).map(([nutrient, amount]) => ({
    nutrient,
    amount,
    basis: food.basis,
  }));
  if (food.kind !== 'branded') return known;
  const estimates = Object.entries(estimateMicronutrients(food)).map(
    ([nutrient, range]) => ({
      nutrient,
      ...range,
      basis: 'estimated' as const,
    }),
  );
  return [...known, ...estimates];
}

/**
 * Best first: the user's own foods, then how well the name fits (see
 * food-match.ts), helped a little by being from their country, checked by a
 * source, and logged often. `texts` are what was typed and other names for it.
 */
function inOrder(
  texts: string[],
  rows: SearchRow[],
  reading?: Reading,
): { row: SearchRow; fit: Fit }[] {
  const queries = texts.map((t) => foodQuery(t, !reading));
  return rows
    .map((row) => {
      const per100 =
        row.kcal === null
          ? undefined
          : {
              kcal: row.kcal,
              protein: row.protein ?? 0,
              carbs: row.carbs ?? 0,
              fat: row.fat ?? 0,
            };
      const fit = queries
        .map((q) => foodFit(q, { ...row, per100 }, reading))
        .reduce((a, b) => (b.score > a.score ? b : a));
      const score =
        fit.score -
        GAP_WEIGHT * Math.min(1.5, fit.gap) +
        (row.mine ? 1 : 0) +
        (row.local ? 0.12 : 0) +
        (row.verified ? 0.1 : 0) +
        0.2 * row.quality +
        0.1 * Math.min(1, Math.log1p(row.popularity) / Math.log(101));
      return { row, fit, score };
    })
    .sort((a, b) => b.score - a.score);
}

/** A database food in the shape the app already reads, plus the Phase 7 fields. */
export function toNormalized(
  food: Pick<
    FoodWithParts,
    | 'id'
    | 'name'
    | 'brand'
    | 'kind'
    | 'source'
    | 'verified'
    | 'imageUrl'
    | 'status'
  > & {
    servings: FoodWithParts['servings'];
    nutrients: FoodWithParts['nutrients'];
    barcodes: FoodWithParts['barcodes'];
  },
  withNutrients: boolean,
): NormalizedFood {
  const n = new Map(food.nutrients.map((x) => [x.nutrient, x]));
  const value = (code: NutrientCode) => n.get(code)?.amount;
  const servings = [...food.servings]
    .sort(
      (a, b) =>
        Number(b.typical) - Number(a.typical) ||
        a.grams - b.grams ||
        a.label.localeCompare(b.label),
    )
    .map((s) => ({ label: s.label, grams: s.grams, typical: s.typical }));
  const typical = servings.find((s) => s.typical);
  const basis = n.get('kcal')?.basis;
  const caffeine = value('caffeine_mg');
  const alcohol = value('alcohol_g');

  const out: NormalizedFood = {
    offId: food.id,
    name: food.name,
    brand: food.brand,
    barcode: food.barcodes[0]?.code ?? null,
    calories: value('kcal') ?? 0,
    proteinG: value('protein_g') ?? 0,
    carbsG: value('carbs_g') ?? 0,
    fatG: value('fat_g') ?? 0,
    servingQty: typical ? typical.grams : 100,
    servingUnit: 'g',
    imageUrl: food.imageUrl,
    ...(caffeine !== undefined ? { caffeineMg: caffeine } : {}),
    ...(alcohol !== undefined ? { alcoholG: alcohol } : {}),
    foodId: food.id,
    kind: food.kind as NormalizedFood['kind'],
    source: food.source,
    verified: food.verified,
    ...(basis === 'measured' || basis === 'label' ? { basis } : {}),
    servings,
    ...(food.status === 'review' ? { underReview: true } : {}),
  };
  if (withNutrients) {
    out.nutrients = Object.fromEntries(
      food.nutrients
        .filter(
          (x) =>
            isNutrientCode(x.nutrient) &&
            (x.basis === 'measured' || x.basis === 'label'),
        )
        .map((x) => [x.nutrient, x.amount]),
    );
  }
  return out;
}
