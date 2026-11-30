import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FoodDuplicatesService } from '../food/food-duplicates.service';
import { FoodQualityService } from '../food/food-quality.service';

/**
 * The review list (Phase 8.2): likely duplicates to merge or keep apart,
 * and foods users reported, held out of search or not yet.
 */

const SUMMARY = {
  id: true,
  name: true,
  brand: true,
  source: true,
  kind: true,
  verified: true,
  status: true,
  quality: true,
  barcodes: { select: { code: true }, take: 5 },
  nutrients: {
    where: { nutrient: { in: ['kcal', 'protein_g', 'carbs_g', 'fat_g'] } },
    select: { nutrient: true, amount: true },
  },
} satisfies Prisma.FoodSelect;

type SummaryRow = Prisma.FoodGetPayload<{ select: typeof SUMMARY }>;

const REPORTS = {
  where: { resolvedAt: null },
  select: { reason: true, note: true, createdAt: true },
  orderBy: { createdAt: 'desc' },
} satisfies Prisma.Food$reportsArgs;

const LIST = 50;

function summary(f: SummaryRow) {
  return {
    id: f.id,
    name: f.name,
    brand: f.brand,
    source: f.source,
    kind: f.kind,
    verified: f.verified,
    status: f.status,
    quality: f.quality,
    barcodes: f.barcodes.map((b) => b.code),
    per100: Object.fromEntries(f.nutrients.map((n) => [n.nutrient, n.amount])),
  };
}

@Injectable()
export class FoodReviewService {
  constructor(
    private prisma: PrismaService,
    private duplicates: FoodDuplicatesService,
    private quality: FoodQualityService,
  ) {}

  async list() {
    const [pairs, held, reported] = await Promise.all([
      this.prisma.foodDuplicate.findMany({
        where: { status: 'open' },
        orderBy: [{ score: 'desc' }, { createdAt: 'asc' }],
        take: LIST,
        include: { food: { select: SUMMARY }, other: { select: SUMMARY } },
      }),
      this.prisma.food.findMany({
        where: { status: 'review' },
        orderBy: { updatedAt: 'asc' },
        take: LIST,
        select: { ...SUMMARY, reports: REPORTS },
      }),
      this.prisma.food.findMany({
        where: { status: 'active', reports: { some: { resolvedAt: null } } },
        orderBy: { reports: { _count: 'desc' } },
        take: LIST,
        select: { ...SUMMARY, reports: REPORTS },
      }),
    ]);
    return {
      duplicates: pairs.map((p) => ({
        id: p.id,
        score: p.score,
        food: summary(p.food),
        other: summary(p.other),
      })),
      held: held.map((f) => ({ ...summary(f), reports: f.reports })),
      reported: reported.map((f) => ({ ...summary(f), reports: f.reports })),
    };
  }

  private async pair(id: string) {
    const pair = await this.prisma.foodDuplicate.findUnique({ where: { id } });
    if (!pair || pair.status !== 'open') {
      throw new NotFoundException('No open duplicate with that id');
    }
    return pair;
  }

  /** Merges a pair (the better source's values are kept). */
  async merge(id: string) {
    const pair = await this.pair(id);
    const keptId = await this.duplicates.merge(pair.foodId, pair.otherId);
    return { keptId };
  }

  /** Two different products: they won't be suggested again. */
  async distinct(id: string) {
    await this.pair(id);
    await this.prisma.foodDuplicate.update({
      where: { id },
      data: { status: 'distinct' },
    });
    return { ok: true };
  }

  /**
   * The numbers are right (or were fixed at the source): back in search,
   * and its reports are closed.
   */
  async restore(foodId: string) {
    return this.decide(foodId, 'active');
  }

  /** Wrong and not fixable here: out of search and barcode lookups. */
  async remove(foodId: string) {
    return this.decide(foodId, 'removed');
  }

  private async decide(foodId: string, status: 'active' | 'removed') {
    const food = await this.prisma.food.findUnique({
      where: { id: foodId },
      select: { id: true },
    });
    if (!food) throw new NotFoundException('Food not found');
    await this.prisma.$transaction([
      this.prisma.food.update({ where: { id: foodId }, data: { status } }),
      this.prisma.foodReport.updateMany({
        where: { foodId, resolvedAt: null },
        data: { resolvedAt: new Date() },
      }),
    ]);
    await this.quality.refresh([foodId]);
    return { status };
  }
}
