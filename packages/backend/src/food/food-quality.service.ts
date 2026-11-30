import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ENERGY_FLOOR_KCAL, ENERGY_TOLERANCE } from './label-checks';

/**
 * Each food's quality score, 0–1, which search ranking uses (Phase 8.2). It
 * starts from the source's own figure (`sourceQuality`: lab tables 1,
 * manufacturers 0.8, Open Food Facts 0.1–0.8 by completeness, a product one
 * GRIT user added 0.4) and adjusts it by:
 *
 * - agreeing readings: other users who read the same label (+0.15 each, two at most);
 * - the checks: energy that doesn't match the macros (−0.2);
 * - age: a product whose data is over 3 years old (−0.1; recipes change);
 * - open reports from users (−0.1 each, three at most);
 * - corrections: how often users who allowed "Improve GRIT's food data"
 *   changed the numbers after logging it (up
 *   to −0.1, once it has 10 logs). Kept small because a changed portion
 *   also counts as a correction (see FoodService.updateFoodLog).
 *
 * The importers keep the adjustment when a source's own figure changes.
 */
export const QUALITY_WEIGHTS = {
  agreement: 0.15,
  maxAgreements: 2,
  energy: 0.2,
  stale: 0.1,
  staleYears: 3,
  report: 0.1,
  maxReports: 3,
  corrected: 0.1,
  minLogs: 10,
} as const;

/** The source quality of a product one GRIT user added. */
export const USER_SOURCE_QUALITY = 0.4;

/**
 * Open reports (from different users) that take a food out of search until
 * someone reviews it. Foods from a government table or a manufacturer take
 * more, since their numbers are rarely the problem.
 */
export const HOLD_AFTER = { unverified: 2, verified: 3 } as const;

const CHUNK = 5000;

const w = QUALITY_WEIGHTS;
// Energy from the macros, with alcohol (7 kcal/g), without and with fibre
// at 2 kcal/g; the same rule as label-checks.ts
const ENERGY = `(4 * n.p + 4 * n.c + 9 * n.f + 7 * coalesce(n.alc, 0))`;
const MISMATCH = `(n.kcal IS NOT NULL AND n.p IS NOT NULL AND n.c IS NOT NULL AND n.f IS NOT NULL
  AND abs(n.kcal - ${ENERGY}) > greatest(${ENERGY_TOLERANCE} * greatest(n.kcal, ${ENERGY}), ${ENERGY_FLOOR_KCAL})
  AND abs(n.kcal - ${ENERGY} - 2 * coalesce(n.fib, 0)) > greatest(${ENERGY_TOLERANCE} * greatest(n.kcal, ${ENERGY} + 2 * coalesce(n.fib, 0)), ${ENERGY_FLOOR_KCAL}))`;

const REFRESH_SQL = `
WITH target AS (SELECT unnest($1::text[]) AS id),
n AS (
  SELECT "foodId",
    max(amount) FILTER (WHERE nutrient = 'kcal') AS kcal,
    max(amount) FILTER (WHERE nutrient = 'protein_g') AS p,
    max(amount) FILTER (WHERE nutrient = 'carbs_g') AS c,
    max(amount) FILTER (WHERE nutrient = 'fat_g') AS f,
    max(amount) FILTER (WHERE nutrient = 'fibre_g') AS fib,
    max(amount) FILTER (WHERE nutrient = 'alcohol_g') AS alc
  FROM food_nutrients
  WHERE "foodId" IN (SELECT id FROM target) AND basis IN ('measured', 'label')
  GROUP BY "foodId"
),
agreed AS (
  -- Other people's readings: the adder agreeing with themselves doesn't count
  SELECT s."foodId", count(DISTINCT s."userId") AS k
  FROM food_submissions s JOIN foods f ON f.id = s."foodId"
  WHERE s."foodId" IN (SELECT id FROM target) AND s.outcome IN ('agreed', 'verified')
    AND s."userId" IS DISTINCT FROM f."addedById"
  GROUP BY s."foodId"
),
reports AS (
  SELECT "foodId", count(*) AS k FROM food_reports
  WHERE "foodId" IN (SELECT id FROM target) AND "resolvedAt" IS NULL
  GROUP BY "foodId"
),
logs AS (
  -- Only from users who allowed "Improve GRIT's food data", as popularity
  SELECT l."foodId", count(*) AS k, count(*) FILTER (WHERE l.corrected) AS fixed
  FROM food_logs l JOIN users u ON u.id = l."userId" AND u."consentFoodData"
  WHERE l."foodId" IN (SELECT id FROM target)
  GROUP BY l."foodId"
),
fetched AS (
  SELECT fs."foodId", max(fs."fetchedAt") AS at
  FROM food_sources fs JOIN foods f ON f.id = fs."foodId" AND fs.source = f.source
  WHERE fs."foodId" IN (SELECT id FROM target)
  GROUP BY fs."foodId"
),
scored AS (
  SELECT f.id, round(least(1, greatest(0,
      f."sourceQuality"
      + ${w.agreement} * least(coalesce(a.k, 0), ${w.maxAgreements})
      - CASE WHEN ${MISMATCH} THEN ${w.energy} ELSE 0 END
      - CASE WHEN f.kind = 'branded' AND fe.at < now() - interval '${w.staleYears} years'
             THEN ${w.stale} ELSE 0 END
      - ${w.report} * least(coalesce(r.k, 0), ${w.maxReports})
      - CASE WHEN coalesce(l.k, 0) >= ${w.minLogs}
             THEN ${w.corrected} * l.fixed::float8 / l.k ELSE 0 END
    ))::numeric, 4)::float8 AS q
  FROM foods f
  LEFT JOIN n ON n."foodId" = f.id
  LEFT JOIN agreed a ON a."foodId" = f.id
  LEFT JOIN reports r ON r."foodId" = f.id
  LEFT JOIN logs l ON l."foodId" = f.id
  LEFT JOIN fetched fe ON fe."foodId" = f.id
  WHERE f.id IN (SELECT id FROM target)
)
UPDATE foods f SET quality = s.q
FROM scored s
WHERE f.id = s.id AND f.quality IS DISTINCT FROM s.q`;

@Injectable()
export class FoodQualityService {
  private readonly logger = new Logger(FoodQualityService.name);

  constructor(private prisma: PrismaService) {}

  /** Recomputes these foods' scores. Returns how many changed. */
  async refresh(ids: string[]): Promise<number> {
    if (!ids.length) return 0;
    return this.prisma.$executeRawUnsafe(REFRESH_SQL, ids);
  }

  /** Every food's score, a chunk at a time. Returns how many changed. */
  async refreshAll(): Promise<number> {
    let changed = 0;
    let after = '';
    for (;;) {
      const rows = await this.prisma.food.findMany({
        where: { id: { gt: after } },
        orderBy: { id: 'asc' },
        select: { id: true },
        take: CHUNK,
      });
      if (!rows.length) break;
      changed += await this.refresh(rows.map((r) => r.id));
      after = rows[rows.length - 1].id;
    }
    this.logger.log(`Food quality refreshed: ${changed} changed`);
    return changed;
  }

  /**
   * Holds a food out of search once enough users have reported it (see
   * HOLD_AFTER). Returns whether it's held.
   */
  async holdIfReported(foodId: string): Promise<boolean> {
    const food = await this.prisma.food.findUnique({
      where: { id: foodId },
      select: { status: true, verified: true, source: true },
    });
    if (!food) return false;
    if (food.status !== 'active') return food.status === 'review';
    const open = await this.prisma.foodReport.count({
      where: { foodId, resolvedAt: null },
    });
    // A product GRIT users verified is still one users added
    const sourceVerified = food.verified && food.source !== 'user';
    const limit = sourceVerified ? HOLD_AFTER.verified : HOLD_AFTER.unverified;
    if (open < limit) return false;
    await this.prisma.food.update({
      where: { id: foodId },
      data: { status: 'review' },
    });
    this.logger.log(`Food ${foodId} held for review after ${open} reports`);
    return true;
  }
}
