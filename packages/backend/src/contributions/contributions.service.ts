import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import OpenAI from 'openai';
import { PrismaService } from '../prisma/prisma.service';
import { AI_MODEL } from '../ai/azure-openai';
import { assertAiConsent } from '../common/ai-consent';
import { giveBackParse, takeParse } from '../common/parse-quota';
import { localToday } from '../common/day';
import { hasProEdTerm } from '../common/safety';
import { FoodDbService } from '../food/food-db.service';
import { FoodDuplicatesService } from '../food/food-duplicates.service';
import {
  FoodQualityService,
  USER_SOURCE_QUALITY,
} from '../food/food-quality.service';
import { USER_SOURCE, cleanRecord, type FoodRecord } from '../food/food-record';
import {
  checkDigitOk,
  normaliseBarcode,
  searchTextOf,
} from '../food/food-text';
import {
  checkLabel,
  LABEL_CODES,
  readingsAgree,
  type LabelCode,
  type Problem,
} from '../food/label-checks';
import type { NormalizedFood } from '../food/food.types';
import {
  LABEL_INSTRUCTIONS,
  LABEL_SCHEMA,
  toDraft,
  type LabelDraft,
  type LabelReading,
} from './label-read';
import { shareWithOff } from './off-share';
import type {
  ContributeDto,
  ReadLabelDto,
  ReportFoodDto,
} from './contributions.dto';

/**
 * Products users add after a barcode miss, readings that verify them, and
 * reports of wrong numbers (Phase 8.1).
 *
 * - A product that passes the checks is added straight away, labelled
 *   unverified and ranked lower until a second user's reading of the same
 *   label agrees. One that fails them isn't added: the user fixes the
 *   numbers or logs it just for themselves.
 * - A reading that differs from a product's numbers counts as a report;
 *   repeated reports hold a food out of search until it's reviewed.
 * - Submissions and reports are rate-limited per user.
 */

export type ContributionOutcome =
  'added' | 'updated' | 'verified' | 'agreed' | 'differs' | 'failed';

export interface ContributionResult {
  outcome: ContributionOutcome;
  problems: Problem[];
  /** The product as GRIT now has it; null when it wasn't added */
  food: NormalizedFood | null;
  /** Users' reports took it out of search until it's reviewed */
  held: boolean;
}

// Per user, over the last 24 hours
export const SUBMISSIONS_PER_DAY = 20;
export const REPORTS_PER_DAY = 20;
const DAY_MS = 86_400_000;

/**
 * Codes a shop prints for its own items (loose produce, deli counters):
 * GS1 "restricted circulation" prefixes, the same code meaning different
 * things in different shops.
 */
export function isShopCode(gtin13: string) {
  return /^(2|02|04)/.test(gtin13);
}

const MESSAGES = {
  shopCode:
    "This is a shop's own code (like loose fruit or deli items), so it can't be added for everyone. Log it by hand instead.",
  badCode: "That barcode doesn't look right. Scan it again.",
  name: "That name can't be used. Use the name printed on the pack.",
  unreadable:
    "Couldn't read a nutrition table in that photo. Try again closer, flat on, in good light.",
};

@Injectable()
export class ContributionsService {
  private readonly logger = new Logger(ContributionsService.name);

  constructor(
    private prisma: PrismaService,
    private db: FoodDbService,
    private quality: FoodQualityService,
    private duplicates: FoodDuplicatesService,
    private openai: OpenAI,
    @Inject(AI_MODEL) private model: string,
  ) {}

  private async userOf(supabaseId: string) {
    const user = await this.prisma.user.findUnique({
      where: { supabaseId },
      select: { id: true, aiConsentAt: true, consentOffSharing: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  // ── Reading a label ───────────────────────────────────────────────────────

  /** Photos of a label as a draft to confirm. Nothing is saved. */
  async readLabel(
    supabaseId: string,
    dto: ReadLabelDto,
    offset: number,
  ): Promise<LabelDraft> {
    const user = await this.userOf(supabaseId);
    assertAiConsent(user);
    const today = localToday(offset);
    // One of the day's AI readings, shared with Smart log
    await takeParse(this.prisma, user.id, today);

    const type = dto.imageType ?? 'image/jpeg';
    const image = (b64: string): OpenAI.Responses.ResponseInputContent => ({
      type: 'input_image',
      image_url: `data:${type};base64,${b64.replace(/\s+/g, '')}`,
      detail: 'high',
    });
    const content: OpenAI.Responses.ResponseInputContent[] = [
      {
        type: 'input_text',
        text: dto.ingredientsBase64
          ? 'The nutrition panel, then the ingredients.'
          : 'The nutrition panel.',
      },
      image(dto.panelBase64),
    ];
    if (dto.ingredientsBase64) content.push(image(dto.ingredientsBase64));

    let reading: LabelReading;
    try {
      const response = await this.openai.responses.create({
        model: this.model,
        instructions: LABEL_INSTRUCTIONS,
        input: [{ role: 'user', content }],
        max_output_tokens: 4000,
        reasoning: { effort: 'low' },
        store: false,
        text: {
          format: {
            type: 'json_schema',
            name: 'label',
            strict: true,
            schema: LABEL_SCHEMA as unknown as Record<string, unknown>,
          },
        },
      });
      reading = JSON.parse(response.output_text) as LabelReading;
    } catch (err) {
      this.logger.warn(`Label read failed: ${(err as Error).message}`);
      await giveBackParse(this.prisma, user.id, today);
      throw new BadGatewayException(
        "Couldn't read the label right now. Try again, or type the numbers in.",
      );
    }

    const draft = toDraft(reading);
    if (!draft) {
      // Not the user's fault often enough (glare, a curved pack) to charge for
      await giveBackParse(this.prisma, user.id, today);
      throw new UnprocessableEntityException(MESSAGES.unreadable);
    }
    return draft;
  }

  // ── Adding and checking products ──────────────────────────────────────────

  async contribute(
    supabaseId: string,
    dto: ContributeDto,
  ): Promise<ContributionResult> {
    const { id: userId, consentOffSharing } = await this.userOf(supabaseId);
    const gtin = normaliseBarcode(dto.barcode);
    if (!gtin || !checkDigitOk(gtin))
      throw new BadRequestException(MESSAGES.badCode);
    if (isShopCode(gtin)) throw new BadRequestException(MESSAGES.shopCode);
    // Other users see the name and brand, so the same rule as display names
    if (hasProEdTerm(dto.name) || hasProEdTerm(dto.brand)) {
      throw new BadRequestException(MESSAGES.name);
    }
    await this.limit(
      this.prisma.foodSubmission.count({
        where: { userId, createdAt: { gt: new Date(Date.now() - DAY_MS) } },
      }),
      SUBMISSIONS_PER_DAY,
      `You can add ${SUBMISSIONS_PER_DAY} products a day. Log the rest by hand for today.`,
    );

    const values = labelValues(dto.nutrients);
    const problems = checkLabel(values, {
      grams: dto.servingGrams,
      kcal: dto.servingKcal,
    });
    const existingId = await this.db.idForBarcode(gtin);
    const existing = existingId
      ? await this.prisma.food.findUnique({
          where: { id: existingId },
          include: { nutrients: true },
        })
      : null;

    const submission = {
      userId,
      barcode: gtin,
      name: dto.name.trim(),
      brand: dto.brand?.trim() || null,
      nutrients: values,
      servingLabel: dto.servingLabel?.trim() || null,
      servingGrams: dto.servingGrams ?? null,
      ingredients: dto.ingredients?.trim() || null,
      problems: problems.map((p) => p.code),
      // The choice on this product, else the user's setting (Settings →
      // Privacy → "Share products I add with Open Food Facts")
      shareOff: dto.shareOff ?? consentOffSharing,
    };

    if (problems.length) {
      await this.prisma.foodSubmission.create({
        data: {
          ...submission,
          foodId: existing?.id ?? null,
          outcome: 'failed',
        },
      });
      return { outcome: 'failed', problems, food: null, held: false };
    }

    // A new product
    if (!existing) {
      const record = userRecord(gtin, dto, values);
      const saved = await this.db.saveRecord(record, { addedById: userId });
      if (!saved?.foodId)
        throw new BadRequestException("Couldn't add that product.");
      const created = await this.prisma.foodSubmission.create({
        data: { ...submission, foodId: saved.foodId, outcome: 'added' },
      });
      // A close match already in the database takes it in (keeping its barcode)
      const foodId = await this.duplicates
        .check(saved.foodId)
        .catch((err: unknown) => {
          this.logger.warn(`Duplicate check failed: ${String(err)}`);
          return saved.foodId!;
        });
      await this.quality.refresh([foodId]);
      if (submission.shareOff) void this.share(created.id);
      return {
        outcome: 'added',
        problems: [],
        food: await this.db.byId(foodId),
        held: false,
      };
    }

    const current = Object.fromEntries(
      existing.nutrients
        .filter((n) => n.basis !== 'estimated')
        .map((n) => [n.nutrient, n.amount]),
    ) as Partial<Record<LabelCode, number>>;

    // The person who added it, fixing their own unverified product
    if (
      existing.source === USER_SOURCE &&
      existing.addedById === userId &&
      !existing.verified
    ) {
      await this.updateOwn(existing.id, gtin, dto, values);
      const created = await this.prisma.foodSubmission.create({
        data: { ...submission, foodId: existing.id, outcome: 'updated' },
      });
      await this.quality.refresh([existing.id]);
      if (submission.shareOff) void this.share(created.id);
      return {
        outcome: 'updated',
        problems: [],
        food: await this.db.byId(existing.id),
        held: false,
      };
    }

    let outcome: ContributionOutcome;
    let held = existing.status === 'review';
    if (readingsAgree(values, current)) {
      // A second person read the same label: a user's product is verified
      const verifies =
        existing.source === USER_SOURCE &&
        !existing.verified &&
        existing.addedById !== userId;
      if (verifies) {
        await this.prisma.food.update({
          where: { id: existing.id },
          data: { verified: true },
        });
      }
      outcome = verifies ? 'verified' : 'agreed';
    } else {
      outcome = 'differs';
      await this.prisma.foodReport.upsert({
        where: { userId_foodId: { userId, foodId: existing.id } },
        create: {
          userId,
          foodId: existing.id,
          reason: 'wrong_values',
          note: readingNote(values),
        },
        update: {
          reason: 'wrong_values',
          note: readingNote(values),
          resolvedAt: null,
        },
      });
      held = await this.quality.holdIfReported(existing.id);
    }
    await this.prisma.foodSubmission.create({
      data: { ...submission, foodId: existing.id, outcome },
    });
    await this.quality.refresh([existing.id]);
    return {
      outcome,
      problems: [],
      food: await this.db.byId(existing.id),
      held,
    };
  }

  /** New values for a product its adder corrects before anyone verified it. */
  private async updateOwn(
    foodId: string,
    gtin: string,
    dto: ContributeDto,
    values: Partial<Record<LabelCode, number>>,
  ) {
    const clean = cleanRecord(userRecord(gtin, dto, values));
    if (!clean) throw new BadRequestException("Couldn't update that product.");
    const names = await this.prisma.foodName.findMany({
      where: { foodId },
      select: { name: true },
    });
    const searchText = searchTextOf(
      clean.name,
      clean.brand,
      names.map((n) => n.name),
    );
    await this.prisma.$transaction([
      this.prisma.food.update({
        where: { id: foodId },
        data: {
          name: clean.name,
          brand: clean.brand,
          ingredients: clean.ingredients,
          searchText,
          coreText: searchText,
        },
      }),
      this.prisma.foodNutrient.deleteMany({ where: { foodId } }),
      this.prisma.foodNutrient.createMany({
        data: Object.entries(clean.nutrients).map(([nutrient, amount]) => ({
          foodId,
          nutrient,
          amount,
          basis: 'label',
        })),
      }),
      this.prisma.foodServing.deleteMany({ where: { foodId } }),
      this.prisma.foodServing.createMany({
        data: clean.servings.map((s) => ({ ...s, foodId })),
      }),
    ]);
  }

  // ── Reports ───────────────────────────────────────────────────────────────

  /** "These numbers are wrong": one report per user and food. */
  async report(supabaseId: string, foodId: string, dto: ReportFoodDto) {
    const { id: userId } = await this.userOf(supabaseId);
    const food = await this.prisma.food.findUnique({
      where: { id: foodId },
      select: { id: true },
    });
    if (!food) throw new NotFoundException('Food not found');
    await this.limit(
      this.prisma.foodReport.count({
        where: { userId, createdAt: { gt: new Date(Date.now() - DAY_MS) } },
      }),
      REPORTS_PER_DAY,
      `You can report ${REPORTS_PER_DAY} foods a day.`,
    );
    const note = dto.note?.trim() || null;
    await this.prisma.foodReport.upsert({
      where: { userId_foodId: { userId, foodId } },
      create: { userId, foodId, reason: dto.reason, note },
      update: { reason: dto.reason, note, resolvedAt: null },
    });
    const held = await this.quality.holdIfReported(foodId);
    await this.quality.refresh([foodId]);
    return { held };
  }

  private async limit(count: Promise<number>, max: number, message: string) {
    if ((await count) >= max) {
      throw new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  // ── Sharing with Open Food Facts ──────────────────────────────────────────

  /** Sends one consented submission to Open Food Facts. Never throws. */
  async share(submissionId: string) {
    try {
      const s = await this.prisma.foodSubmission.findUnique({
        where: { id: submissionId },
      });
      if (
        !s ||
        !s.shareOff ||
        s.sharedAt ||
        !['added', 'updated'].includes(s.outcome)
      )
        return;
      const ok = await shareWithOff({
        barcode: s.barcode,
        name: s.name,
        brand: s.brand,
        servingLabel: s.servingLabel,
        servingGrams: s.servingGrams,
        nutrients: s.nutrients as Partial<Record<LabelCode, number>>,
        ingredients: s.ingredients,
      });
      if (ok) {
        await this.prisma.foodSubmission.update({
          where: { id: s.id },
          data: { sharedAt: new Date() },
        });
      }
    } catch (err) {
      this.logger.warn(
        `Sharing ${submissionId} with Open Food Facts failed: ${String(err)}`,
      );
    }
  }

  /** Retries consented products from the last week that weren't sent yet. */
  async retryShares() {
    const pending = await this.prisma.foodSubmission.findMany({
      where: {
        shareOff: true,
        sharedAt: null,
        outcome: { in: ['added', 'updated'] },
        createdAt: { gt: new Date(Date.now() - 7 * DAY_MS) },
      },
      select: { id: true },
      take: 200,
    });
    for (const { id } of pending) await this.share(id);
    return pending.length;
  }
}

/** The label's values per 100 g, rounded, with empty ones left out. */
export function labelValues(n: Partial<Record<LabelCode, number>>) {
  const out: Partial<Record<LabelCode, number>> = {};
  for (const code of LABEL_CODES) {
    const v = n[code];
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[code] = Number(v.toPrecision(4));
    }
  }
  return out as Partial<Record<LabelCode, number>> & { kcal: number };
}

/** A user's product as a food record (see food-record.ts). */
function userRecord(
  gtin: string,
  dto: ContributeDto,
  values: Partial<Record<LabelCode, number>>,
): FoodRecord {
  return {
    source: USER_SOURCE,
    externalId: gtin,
    fetchedAt: new Date(),
    name: dto.name,
    brand: dto.brand,
    kind: 'branded',
    ingredients: dto.ingredients,
    countries: dto.country ? [dto.country.toLowerCase()] : [],
    barcodes: [gtin],
    servings: dto.servingGrams
      ? [
          {
            label: dto.servingLabel?.trim() || '1 serving',
            grams: dto.servingGrams,
            typical: true,
          },
        ]
      : [],
    nutrients: values,
    basis: 'label',
    quality: USER_SOURCE_QUALITY,
    verified: false,
  };
}

/** A differing reading, kept on the report for the reviewer. */
function readingNote(v: Partial<Record<LabelCode, number>>) {
  return `Label read as ${v.kcal} kcal, ${v.protein_g ?? 0} g protein, ${v.carbs_g ?? 0} g carbs, ${v.fat_g ?? 0} g fat per 100 g`;
}
