import { HttpException } from '@nestjs/common';
import type OpenAI from 'openai';
import { TestDb } from '../test-utils/db';
import { localToday } from '../common/day';
import { FoodDbService } from '../food/food-db.service';
import { FoodDuplicatesService } from '../food/food-duplicates.service';
import { FoodQualityService } from '../food/food-quality.service';
import { FoodService } from '../food/food.service';
import { searchTextOf } from '../food/food-text';
import { ContributionsService } from './contributions.service';
import { FoodReviewService } from './food-review.service';
import type { ContributeDto } from './contributions.dto';
import type { LabelReading } from './label-read';

// Products here use made-up words ("zindleflap", "quorbix") and barcodes
// starting 990 (GS1 coupon codes, never on a product), so real data in the
// same database can't match them. They're removed afterwards.

const db = new TestDb();
const foodDb = new FoodDbService(db.prisma);
const food = new FoodService(db.prisma, foodDb);
const quality = new FoodQualityService(db.prisma);
const duplicates = new FoodDuplicatesService(db.prisma, quality);
const review = new FoodReviewService(db.prisma, duplicates, quality);

let modelReply: unknown = null;
const model = {
  responses: {
    create: () =>
      modelReply instanceof Error
        ? Promise.reject(modelReply)
        : Promise.resolve({ output_text: JSON.stringify(modelReply) }),
  },
} as unknown as OpenAI;
const contributions = new ContributionsService(
  db.prisma,
  foodDb,
  quality,
  duplicates,
  model,
  'test-model',
);

/** A random, valid GTIN-13 starting 990. */
function barcode() {
  const body = `990${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  const sum = [...body].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

// A label that passes the checks: 4·8 + 4·60 + 9·17 = 425 kcal
const label = { kcal: 430, protein_g: 8, carbs_g: 60, fat_g: 17, sugars_g: 20 };
const add = (
  supabaseId: string,
  code: string,
  over: Partial<ContributeDto> = {},
) =>
  contributions.contribute(supabaseId, {
    barcode: code,
    name: 'Zindleflap Oat Bar',
    // A brand of its own, so tests' products aren't duplicates of each other
    brand: `Quorbix ${code.slice(3, 12)}`,
    servingLabel: '1 bar',
    servingGrams: 40,
    nutrients: label,
    ...over,
  });

async function cleanup() {
  await db.prisma.food.deleteMany({
    where: {
      OR: [
        { id: { startsWith: 'user_990' } },
        { id: { startsWith: 'test_p8_' } },
      ],
    },
  });
}

beforeAll(cleanup);
afterAll(async () => {
  await cleanup();
  await db.cleanup();
});

describe('adding a product after a barcode miss', () => {
  it('adds a product that passes the checks, unverified', async () => {
    const u = await db.user();
    const code = barcode();
    const res = await add(u.supabaseId, code, { country: 'GB' });
    expect(res.outcome).toBe('added');
    expect(res.food).toMatchObject({
      name: 'Zindleflap Oat Bar',
      brand: `Quorbix ${code.slice(3, 12)}`,
      source: 'user',
      verified: false,
      calories: 430,
      servings: [{ label: '1 bar', grams: 40, typical: true }],
    });

    // Another phone finds it by barcode and by search
    const other = await db.user();
    const scanned = await food.lookupBarcode(code, {
      supabaseId: other.supabaseId,
    });
    expect(scanned.foodId).toBe(`user_${code}`);
    const found = await foodDb.search('zindleflap oat');
    expect(found.map((f) => f.foodId)).toContain(`user_${code}`);

    const row = await db.prisma.food.findUnique({
      where: { id: `user_${code}` },
      include: { sources: true },
    });
    expect(row).toMatchObject({
      addedById: u.id,
      countries: ['gb'],
      sourceQuality: 0.4,
      quality: 0.4,
    });
    expect(row?.sources[0]).toMatchObject({ source: 'user', externalId: code });
  });

  it("shares with Open Food Facts by the user's setting unless they choose", async () => {
    const u = await db.user();
    await db.prisma.user.update({
      where: { id: u.id },
      data: { consentOffSharing: true },
    });
    const byDefault = barcode();
    await add(u.supabaseId, byDefault);
    const declined = barcode();
    await add(u.supabaseId, declined, {
      shareOff: false,
      name: 'Zindleflap Wafer',
    });
    const rows = await db.prisma.foodSubmission.findMany({
      where: { barcode: { in: [byDefault, declined] } },
    });
    const shared = Object.fromEntries(rows.map((r) => [r.barcode, r.shareOff]));
    expect(shared).toEqual({ [byDefault]: true, [declined]: false });
    // Not sent: the test environment has no Open Food Facts account
    expect(rows.every((r) => r.sharedAt === null)).toBe(true);
  });

  it("doesn't add a product that fails the checks", async () => {
    const u = await db.user();
    const code = barcode();
    const res = await add(u.supabaseId, code, {
      nutrients: { ...label, kcal: 130 },
    });
    expect(res.outcome).toBe('failed');
    expect(res.problems.map((p) => p.code)).toEqual(['energy']);
    expect(res.food).toBeNull();
    expect(await foodDb.byBarcode(code)).toBeNull();
    const kept = await db.prisma.foodSubmission.findFirst({
      where: { barcode: code },
    });
    expect(kept).toMatchObject({ outcome: 'failed', problems: ['energy'] });
  });

  it("refuses a shop's own code and a code with a wrong check digit", async () => {
    const u = await db.user();
    await expect(add(u.supabaseId, '2012345678903')).rejects.toThrow(
      "shop's own code",
    );
    const code = barcode();
    const wrong = `${code.slice(0, 12)}${(Number(code[12]) + 1) % 10}`;
    await expect(add(u.supabaseId, wrong)).rejects.toThrow(
      "doesn't look right",
    );
  });

  it('refuses names other users could be harmed by', async () => {
    const u = await db.user();
    await expect(
      add(u.supabaseId, barcode(), { name: 'Thinspo bar' }),
    ).rejects.toThrow("can't be used");
  });

  it('limits how many products a user adds a day', async () => {
    const u = await db.user();
    await db.prisma.foodSubmission.createMany({
      data: Array.from({ length: 20 }, () => ({
        userId: u.id,
        barcode: barcode(),
        name: 'x',
        nutrients: {},
        problems: [],
        outcome: 'failed',
      })),
    });
    const err = await add(u.supabaseId, barcode()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(429);
  });
});

describe('verifying and correcting', () => {
  it("is verified when a second user's reading agrees", async () => {
    const adder = await db.user();
    const code = barcode();
    await add(adder.supabaseId, code);

    // The adder reading it again doesn't verify their own product
    const again = await add(adder.supabaseId, code, {
      nutrients: { ...label, kcal: 428 },
    });
    expect(again.outcome).toBe('updated');
    expect(again.food?.verified).toBe(false);
    expect(again.food?.calories).toBe(428);

    const second = await db.user();
    const res = await add(second.supabaseId, code, {
      name: 'Oat bar',
      nutrients: { ...label, fat_g: 16.5 },
    });
    expect(res.outcome).toBe('verified');
    expect(res.food).toMatchObject({ verified: true, calories: 428 });
    const row = await db.prisma.food.findUnique({
      where: { id: `user_${code}` },
    });
    // 0.4 + one agreeing reading
    expect(row?.quality).toBeCloseTo(0.55);

    // A third agreeing reading is thanks, not another verification
    const third = await db.user();
    expect((await add(third.supabaseId, code)).outcome).toBe('agreed');
  });

  it('holds a product out of search after two differing readings', async () => {
    const adder = await db.user();
    const code = barcode();
    await add(adder.supabaseId, code, { name: 'Quorbix Zindleflap Crisps' });
    const differ = { ...label, kcal: 520, fat_g: 27, carbs_g: 55 };

    const first = await db.user();
    const one = await add(first.supabaseId, code, { nutrients: differ });
    expect(one).toMatchObject({ outcome: 'differs', held: false });
    const second = await db.user();
    const two = await add(second.supabaseId, code, { nutrients: differ });
    expect(two).toMatchObject({ outcome: 'differs', held: true });

    const found = await foodDb.search('quorbix zindleflap crisps');
    expect(found.map((f) => f.foodId)).not.toContain(`user_${code}`);
    // Still found by its barcode, marked
    expect(await foodDb.byBarcode(code)).toMatchObject({ underReview: true });

    // The reviewer puts it back, closing the reports
    await review.restore(`user_${code}`);
    expect((await foodDb.byBarcode(code))?.underReview).toBeUndefined();
    expect(
      await db.prisma.foodReport.count({
        where: { foodId: `user_${code}`, resolvedAt: null },
      }),
    ).toBe(0);
  });

  it('takes more reports to hold a food from a government table', async () => {
    const id = 'test_p8_gov';
    await db.prisma.food.create({
      data: {
        id,
        name: 'Zindleflap, raw',
        kind: 'generic',
        source: 'cofid',
        verified: true,
        quality: 1,
        sourceQuality: 1,
        searchText: searchTextOf('Zindleflap, raw'),
        countries: ['gb'],
      },
    });
    const reports = [];
    for (let i = 0; i < 3; i++) {
      const u = await db.user();
      reports.push(
        await contributions.report(u.supabaseId, id, {
          reason: 'wrong_values',
        }),
      );
    }
    expect(reports.map((r) => r.held)).toEqual([false, false, true]);
    const row = await db.prisma.food.findUnique({ where: { id } });
    // Three open reports: 1 − 0.3
    expect(row).toMatchObject({ status: 'review', quality: 0.7 });
  });
});

describe('reading a label', () => {
  const reading = (over: Partial<LabelReading> = {}): LabelReading => ({
    readable: true,
    basis: 'per_100g',
    name: null,
    brand: null,
    servingLabel: '1 bar',
    servingGrams: 40,
    servingKcal: 172,
    energyKcal: 430,
    energyKj: null,
    protein: 8,
    carbs: 60,
    sugars: 20,
    fat: 17,
    satFat: null,
    fibre: null,
    saltG: 0.5,
    sodiumMg: null,
    ingredients: null,
    ...over,
  });
  const read = (supabaseId: string) =>
    contributions.readLabel(supabaseId, { panelBase64: 'aGVsbG8=' }, 0);
  const used = async (id: string) =>
    (await db.prisma.user.findUnique({ where: { id } }))?.aiParseCount ?? 0;

  it('drafts the label per 100 g, using one AI reading', async () => {
    const u = await db.user();
    modelReply = reading();
    const draft = await read(u.supabaseId);
    expect(draft.nutrients).toMatchObject({ kcal: 430, sodium_mg: 200 });
    expect(draft.problems).toEqual([]);
    expect(await used(u.id)).toBe(1);
  });

  it("gives the reading back when the photo isn't a readable label", async () => {
    const u = await db.user();
    modelReply = reading({ readable: false });
    await expect(read(u.supabaseId)).rejects.toThrow('nutrition table');
    expect(await used(u.id)).toBe(0);
    modelReply = new Error('model down');
    await expect(read(u.supabaseId)).rejects.toThrow("Couldn't read");
    expect(await used(u.id)).toBe(0);
    const today = (await db.prisma.user.findUnique({ where: { id: u.id } }))
      ?.aiParseDay;
    expect(today === null || today === localToday(0)).toBe(true);
  });

  it('needs AI consent', async () => {
    const u = await db.user({ aiConsent: false });
    modelReply = reading();
    await expect(read(u.supabaseId)).rejects.toThrow('AI provider');
  });
});

describe('duplicates and review', () => {
  async function seedProduct(
    id: string,
    code: string,
    over: { name?: string; kcal?: number } = {},
  ) {
    const name = over.name ?? 'Quorbix Zindleflap Granola';
    await db.prisma.food.create({
      data: {
        id,
        name,
        brand: 'Quorbix',
        kind: 'branded',
        source: 'off',
        quality: 0.6,
        sourceQuality: 0.6,
        searchText: searchTextOf(name, 'Quorbix'),
        countries: ['gb'],
        barcodes: { create: { code } },
        servings: { create: { label: '1 bowl', grams: 45, typical: true } },
        nutrients: {
          create: Object.entries({ ...label, kcal: over.kcal ?? 430 }).map(
            ([nutrient, amount]) => ({ nutrient, amount, basis: 'label' }),
          ),
        },
        sources: {
          create: {
            id: `off:${id}`,
            source: 'off',
            externalId: id,
            fetchedAt: new Date(),
          },
        },
      },
    });
  }

  it('merges a new product into the same one with another barcode', async () => {
    const offCode = barcode();
    await seedProduct('test_p8_granola', offCode);
    const u = await db.user();
    const log = await food.logFood(u.supabaseId, {
      name: 'Granola',
      mealType: 'breakfast',
      calories: 194,
      foodId: 'test_p8_granola',
      grams: 45,
    });

    const code = barcode();
    const res = await add(u.supabaseId, code, {
      name: 'Quorbix Zindleflap Granola',
      brand: 'Quorbix',
      servingLabel: '1 serving',
    });
    // Open Food Facts' product is kept; the new barcode is now its
    expect(res.outcome).toBe('added');
    expect(res.food?.foodId).toBe('test_p8_granola');
    expect((await foodDb.byBarcode(code))?.foodId).toBe('test_p8_granola');
    expect((await foodDb.byBarcode(offCode))?.foodId).toBe('test_p8_granola');
    expect(
      await db.prisma.food.findUnique({ where: { id: `user_${code}` } }),
    ).toBeNull();
    const kept = await db.prisma.food.findUnique({
      where: { id: 'test_p8_granola' },
      include: { servings: true, sources: true, submissions: true },
    });
    expect(kept?.servings.map((s) => s.label).sort()).toEqual([
      '1 bowl',
      '1 serving',
    ]);
    expect(kept?.sources.map((s) => s.source).sort()).toEqual(['off', 'user']);
    expect(kept?.submissions).toHaveLength(1);
    expect(
      (await db.prisma.foodLog.findUnique({ where: { id: log.id } }))?.foodId,
    ).toBe('test_p8_granola');
  });

  it('queues a likely duplicate, and the reviewer decides', async () => {
    await seedProduct('test_p8_muesli_a', barcode(), {
      name: 'Quorbix Zindleflap Muesli Fruit',
    });
    await seedProduct('test_p8_muesli_b', barcode(), {
      name: 'Quorbix Zindleflap Fruit Muesli',
      kcal: 445,
    });
    expect(await duplicates.check('test_p8_muesli_b')).toBe('test_p8_muesli_b');
    const list = await review.list();
    const pair = list.duplicates.find(
      (d) =>
        d.food.id === 'test_p8_muesli_a' && d.other.id === 'test_p8_muesli_b',
    );
    expect(pair).toBeDefined();

    await review.distinct(pair!.id);
    // Not suggested again
    await duplicates.check('test_p8_muesli_b');
    const again = await db.prisma.foodDuplicate.findUnique({
      where: { id: pair!.id },
    });
    expect(again?.status).toBe('distinct');
  });

  it('a removed food is gone from barcode lookups too', async () => {
    const code = barcode();
    await seedProduct('test_p8_removed', code, {
      name: 'Quorbix Zindleflap Wafer',
    });
    await review.remove('test_p8_removed');
    expect(await foodDb.byBarcode(code)).toBeNull();
    expect(
      (await foodDb.search('quorbix zindleflap wafer')).map((f) => f.foodId),
    ).not.toContain('test_p8_removed');
  });
});

describe('quality and trust', () => {
  it('lowers the score of a food whose energy does not add up', async () => {
    await db.prisma.food.create({
      data: {
        id: 'test_p8_mismatch',
        name: 'Zindleflap mismatch',
        kind: 'generic',
        source: 'cnf',
        verified: true,
        quality: 1,
        sourceQuality: 1,
        searchText: 'zindleflap mismatch',
        countries: ['ca'],
        nutrients: {
          create: [
            { nutrient: 'kcal', amount: 100, basis: 'measured' },
            { nutrient: 'protein_g', amount: 10, basis: 'measured' },
            { nutrient: 'carbs_g', amount: 40, basis: 'measured' },
            { nutrient: 'fat_g', amount: 10, basis: 'measured' },
          ],
        },
      },
    });
    await quality.refresh(['test_p8_mismatch']);
    const row = await db.prisma.food.findUnique({
      where: { id: 'test_p8_mismatch' },
    });
    expect(row?.quality).toBeCloseTo(0.8);
  });

  it("counts this week's logs from verified foods", async () => {
    const u = await db.user();
    const code = barcode();
    const added = await add(u.supabaseId, code, { name: 'Zindleflap Bar' });
    await food.logFood(u.supabaseId, {
      name: 'Zindleflap Bar',
      mealType: 'snack',
      calories: 172,
      foodId: added.food!.foodId,
      grams: 40,
    });
    await food.logFood(u.supabaseId, {
      name: 'Apple',
      mealType: 'snack',
      calories: 52,
    });
    const week = await food.getWeeklySummary(u.supabaseId, 0);
    expect(week).toMatchObject({ logs: 2, verifiedLogs: 0 });
    await db.prisma.food.update({
      where: { id: added.food!.foodId! },
      data: { verified: true },
    });
    expect(await food.getWeeklySummary(u.supabaseId, 0)).toMatchObject({
      logs: 2,
      verifiedLogs: 1,
    });
  });
});
