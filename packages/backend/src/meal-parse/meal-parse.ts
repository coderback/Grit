/**
 * Turning an AI reading of a meal into loggable items. The model splits the
 * meal and estimates portions; nutrition comes from the user's own memory of
 * a food first, then GRIT's food database (measured values for plain foods,
 * labels for branded ones), and only then the model's estimate, which is
 * checked against its own macros.
 */

export interface ModelItem {
  name: string;
  brand: string | null;
  portion: string;
  grams: number;
  /** Whether the user said how much (e.g. "200 g", "2 eggs") */
  quantityStated: boolean;
  /**
   * Whether they said anything about how much: an amount, or "a bowl of",
   * "large", "half". Without it, the grams are the model's guess
   */
  amountDescribed: boolean;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  caffeineMgPer100g: number;
  alcoholGPer100g: number;
  category: FoodCategory;
  confidence: 'high' | 'medium' | 'low';
}

export const FOOD_CATEGORIES = [
  'meat_fish',
  'eggs',
  'dairy',
  'grains_bread',
  'vegetables',
  'fruit',
  'legumes',
  'nuts_seeds',
  'oils_fats',
  'sweets_snacks',
  'drinks',
  'mixed_dish',
  'other',
] as const;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export interface Per100 {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** mg per 100 g; missing means unknown */
  caffeine?: number;
  /** g of alcohol per 100 g */
  alcohol?: number;
}

export interface Memory extends Per100 {
  usualGrams: number;
  /** The database food it was matched to, if any */
  foodId?: string | null;
}

/** How much of a food people typically eat at one go. */
export interface Portion {
  label: string;
  grams: number;
}

/** A food from GRIT's database matched to an item. */
export interface DbMatch extends Per100 {
  /** From food diaries, so closer than a guess when no amount was given */
  portion?: Portion;
  foodId?: string;
  basis?: 'measured' | 'label';
  /** From a government table or a manufacturer's own data */
  verified?: boolean;
}

export type ItemSource = 'memory' | 'database' | 'estimate';

export interface ParsedItem {
  name: string;
  brand: string | null;
  portion: string;
  grams: number;
  per100: Per100;
  source: ItemSource;
  confidence: 'high' | 'medium' | 'low';
  category: FoodCategory;
  /** Protein or fat is outside what's normal for the category */
  check: boolean;
  // From GRIT's food database (Phase 7); optional, so older apps ignore them
  foodId?: string;
  basis?: 'measured' | 'label';
  verified?: boolean;
}

export const MEAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'question', 'cookingFatUnclear'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'name',
          'brand',
          'portion',
          'grams',
          'quantityStated',
          'amountDescribed',
          'kcalPer100g',
          'proteinPer100g',
          'carbsPer100g',
          'fatPer100g',
          'caffeineMgPer100g',
          'alcoholGPer100g',
          'category',
          'confidence',
        ],
        properties: {
          name: { type: 'string' },
          brand: { type: ['string', 'null'] },
          portion: { type: 'string' },
          grams: { type: 'number' },
          quantityStated: { type: 'boolean' },
          amountDescribed: { type: 'boolean' },
          kcalPer100g: { type: 'number' },
          proteinPer100g: { type: 'number' },
          carbsPer100g: { type: 'number' },
          fatPer100g: { type: 'number' },
          caffeineMgPer100g: { type: 'number' },
          alcoholGPer100g: { type: 'number' },
          category: { type: 'string', enum: [...FOOD_CATEGORIES] },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
      },
    },
    question: { type: ['string', 'null'] },
    cookingFatUnclear: { type: 'boolean' },
  },
} as const;

// What's normal per 100 g, generously, so only clear mistakes are flagged
// (grilled chicken at 2 g protein, or rice at 40 g fat)
const RANGES: Partial<
  Record<FoodCategory, { protein: [number, number]; fat: [number, number] }>
> = {
  meat_fish: { protein: [8, 45], fat: [0, 45] },
  eggs: { protein: [8, 16], fat: [3, 25] },
  grains_bread: { protein: [1, 20], fat: [0, 30] },
  vegetables: { protein: [0, 10], fat: [0, 20] },
  fruit: { protein: [0, 5], fat: [0, 40] },
  legumes: { protein: [4, 40], fat: [0, 25] },
  nuts_seeds: { protein: [5, 40], fat: [25, 80] },
  oils_fats: { protein: [0, 3], fat: [50, 100] },
  drinks: { protein: [0, 12], fat: [0, 12] },
};

/** True when protein or fat is outside the normal range for the category. */
export function needsCheck(category: FoodCategory, per100: Per100) {
  const r = RANGES[category];
  if (!r) return false;
  return (
    per100.protein < r.protein[0] ||
    per100.protein > r.protein[1] ||
    per100.fat < r.fat[0] ||
    per100.fat > r.fat[1]
  );
}

/** Cooking oil, for the "Cooked in oil?" answer. */
export const COOKING_OIL: Per100 = {
  kcal: 884,
  protein: 0,
  carbs: 0,
  fat: 100,
};
export const OIL_AMOUNTS = { none: 0, a_little: 5, a_lot: 15 } as const;

/** The same food, ignoring case, spacing, punctuation and plurals. */
export function memoryKey(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/[^\p{L}\p{N} ]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean)
      // "eggs" and "egg" are one food; "hummus" and "glass" stay as they are
      .map((w) => (w.length > 3 && /[^su]s$/.test(w) ? w.slice(0, -1) : w))
      .join(' ')
  );
}

/**
 * The instructions, plus the foods this person has logged before, so the
 * model calls them by the same names and their numbers can be reused.
 */
export function mealInstructions(knownFoods: string[]) {
  if (!knownFoods.length) return MEAL_INSTRUCTIONS;
  return `${MEAL_INSTRUCTIONS}

Foods this person has logged before: ${knownFoods.map((f) => JSON.stringify(f)).join(', ')}.
When an item is one of these (same food, even if described differently), use that exact name.`;
}

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

/**
 * Keeps an estimate physically possible: macros within 100 g, and calories
 * consistent with them (4/4/9 kcal per gram, and 7 for alcohol). Where the
 * stated calories and the macros disagree by more than 30%, the macros win.
 */
export function saneEstimate(p: Per100): Per100 {
  let protein = clamp(p.protein, 0, 100);
  let carbs = clamp(p.carbs, 0, 100);
  let fat = clamp(p.fat, 0, 100);
  const mass = protein + carbs + fat;
  if (mass > 100) {
    protein = (protein / mass) * 100;
    carbs = (carbs / mass) * 100;
    fat = (fat / mass) * 100;
  }
  const alcohol = clamp(p.alcohol ?? 0, 0, 80);
  const fromMacros = protein * 4 + carbs * 4 + fat * 9 + alcohol * 7;
  let kcal = clamp(p.kcal, 0, 900);
  if (fromMacros > 0 && Math.abs(kcal - fromMacros) / fromMacros > 0.3)
    kcal = fromMacros;
  return {
    kcal: round1(kcal),
    protein: round1(protein),
    carbs: round1(carbs),
    fat: round1(fat),
  };
}

/** Picks where each item's nutrition comes from, and its portion. */
export function groundItem(
  item: ModelItem,
  memory: Memory | undefined,
  database: DbMatch | undefined,
): ParsedItem {
  const grams = clamp(Math.round(item.grams), 1, 2000);
  const category = (FOOD_CATEGORIES as readonly string[]).includes(
    item.category,
  )
    ? item.category
    : 'other';
  // Labels rarely give caffeine or alcohol, so the reading fills them in
  const drink = {
    caffeine: clamp(item.caffeineMgPer100g, 0, 5000),
    alcohol: clamp(item.alcoholGPer100g, 0, 80),
  };
  if (memory) {
    return {
      name: item.name,
      brand: item.brand,
      portion: item.quantityStated
        ? item.portion
        : `your usual ${Math.round(memory.usualGrams)} g`,
      // "Oats" with no amount means their usual amount
      grams: item.quantityStated ? grams : Math.round(memory.usualGrams),
      per100: {
        kcal: memory.kcal,
        protein: memory.protein,
        carbs: memory.carbs,
        fat: memory.fat,
        caffeine: memory.caffeine ?? drink.caffeine,
        alcohol: memory.alcohol ?? drink.alcohol,
      },
      source: 'memory',
      confidence: 'high',
      category,
      // Their own numbers, so not second-guessed
      check: false,
      // Its database food: the remembered link, else a match whose
      // calories agree with the person's own numbers
      ...(memory.foodId
        ? { foodId: memory.foodId }
        : database?.foodId && sameAsEaten(database.kcal, memory.kcal)
          ? { foodId: database.foodId }
          : {}),
    };
  }
  if (database) {
    // Within what a log accepts, whatever the source said
    const per100: Per100 = {
      kcal: clamp(database.kcal, 0, 900),
      protein: clamp(database.protein, 0, 100),
      carbs: clamp(database.carbs, 0, 100),
      fat: clamp(database.fat, 0, 100),
      caffeine: database.caffeine ?? drink.caffeine,
      alcohol: database.alcohol ?? drink.alcohol,
    };
    // "Toast", with nothing about how much: what people usually have
    const usual =
      item.quantityStated || item.amountDescribed
        ? undefined
        : database.portion;
    return {
      name: item.name,
      brand: item.brand,
      portion: usual ? usual.label : item.portion,
      grams: usual ? clamp(Math.round(usual.grams), 1, 2000) : grams,
      per100,
      source: 'database',
      confidence: item.confidence,
      category,
      // A government table or the maker's own label isn't second-guessed
      check: database.verified ? false : needsCheck(category, per100),
      ...(database.foodId ? { foodId: database.foodId } : {}),
      ...(database.basis ? { basis: database.basis } : {}),
      ...(database.verified !== undefined
        ? { verified: database.verified }
        : {}),
    };
  }
  const per100 = {
    ...saneEstimate({
      kcal: item.kcalPer100g,
      protein: item.proteinPer100g,
      carbs: item.carbsPer100g,
      fat: item.fatPer100g,
      alcohol: item.alcoholGPer100g,
    }),
    ...drink,
  };
  return {
    name: item.name,
    brand: item.brand,
    portion: item.portion,
    grams,
    per100,
    source: 'estimate',
    confidence: item.confidence,
    category,
    check: needsCheck(category, per100),
  };
}

/** An item's totals for its grams. */
export function totals(per100: Per100, grams: number) {
  const f = grams / 100;
  return {
    calories: Math.round(per100.kcal * f),
    proteinG: round1(per100.protein * f),
    carbsG: round1(per100.carbs * f),
    fatG: round1(per100.fat * f),
    caffeineMg:
      per100.caffeine != null ? Math.round(per100.caffeine * f) : null,
    alcoholG: per100.alcohol != null ? round1(per100.alcohol * f) : null,
  };
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

export const MEAL_INSTRUCTIONS = `You read meals for a calorie tracker. Split what the person ate into separate foods.

For each food:
- name: short and generic ("fried egg", "sourdough toast"), brand only if they named one or it's clearly visible.
- grams eaten: use their amount if they said it; otherwise a realistic portion for what they described or what the photo shows. Say in "portion" what you assumed ("2 large eggs", "1 tbsp").
- quantityStated: true only if they gave the amount.
- amountDescribed: true if they said anything about how much of this food: a number, "a" or "an", "some", a size, or a container ("a banana", "bowl of rice", "large coffee", "half an avocado"). False if they only named it ("toast", "rice with chicken").
- nutrition per 100 g as eaten (cooked, with typical preparation).
- Hidden calories are the usual reason trackers undercount: list dressings, sauces, sugar in drinks and toppings as their own items when they're likely to be there.
- Cooking fat: if they said how it was cooked, or the photo clearly shows it fried or in oil, list the oil or butter as its own item. If it was probably cooked in fat but you can't tell how much, don't add it: set cookingFatUnclear to true and the app will ask. Otherwise cookingFatUnclear is false.
- caffeineMgPer100g and alcoholGPer100g: typical amounts per 100 g (0 if none). Coffee and tea have caffeine; beer, wine and spirits have alcohol.
- category: the kind of food.
- confidence: how sure you are of the portion.

If one detail other than cooking fat would change the total a lot and you can't tell (portion size of the main food, sugar in a drink), ask about it in "question" (one short question). Otherwise question is null.
Don't give advice. Only food the person ate.`;

/**
 * Whether a database food's calories are close enough to the reading's to
 * be the same thing as eaten: raw rice (365 kcal per 100 g) isn't cooked
 * rice (130), and raw chicken breast (120) isn't roasted (165). Within
 * 20% unless told otherwise, or 15 kcal for very light foods.
 */
export function sameAsEaten(dbKcal: number, readKcal: number, within = 0.2) {
  if (!(readKcal > 0)) return false;
  if (readKcal < 40) return Math.abs(dbKcal - readKcal) <= 15;
  return Math.abs(dbKcal - readKcal) / readKcal <= within;
}
