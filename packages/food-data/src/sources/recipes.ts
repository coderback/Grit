import {
  NUTRIENT_CODES,
  type NutrientCode,
  type NutrientValues,
} from '../../../backend/src/food/nutrients';
import { foodIdOf, type FoodRecord } from '../record';

/**
 * GRIT's own recipes (Phase 8.3): regional dishes worked out from the
 * measured foods already in the database (USDA, CoFID, CNF, CIQUAL), the way
 * national tables calculate their own recipes. A plate of a local dish then
 * has real nutrients and scales with portion size.
 *
 * A recipe lists its ingredients as they go into the pot, and how much
 * the pot weighs once cooked (the yield: water boiled off, or absorbed).
 * The dish's values per 100 g are the ingredients' totals over the cooked
 * weight. Where a dish is cooked, the vitamins that heat destroys most
 * (C, folate, thiamin) are left out rather than overstated.
 */

export interface RecipeIngredient {
  /** A food in GRIT's database, e.g. "fdc_ndb-20046" */
  food: string;
  /** Grams as they go into the pot */
  grams: number;
  /**
   * For a dried form of a fresh food the database lacks: each gram counts
   * as this many grams of `food`. Dried crayfish and stockfish are about
   * 4.5 (fresh ~80% water, dried ~10–15%)
   */
  concentrate?: number;
  /**
   * What `food` is, when it stands in for one the database lacks because its
   * published calories and macros are close ("chickpeas" for bambara beans).
   * Only those count: its vitamins and minerals are treated as unknown
   */
  standIn?: string;
  /** What it is in the recipe, for people reading it: "parboiled rice" */
  label: string;
}

export interface Recipe {
  /** Stable, e.g. "ng-jollof-rice": the food id is grit_ng-jollof-rice */
  id: string;
  name: string;
  /** Local names, by BCP 47 language: "yo", "ig", "ha", "pcm", "en-NG" */
  names: { name: string; lang: string }[];
  category: string;
  /** ISO 3166-1 alpha-2, lowercase */
  countries: string[];
  ingredients: RecipeIngredient[];
  /**
   * The cooked weight as a share of the ingredients' total weight: 0.85
   * when 15% boils off. 1 for dishes that don't lose or gain water
   */
  yield: number;
  /** Cooked with heat: heat-sensitive vitamins are left out */
  cooked: boolean;
  /** Local portions; the typical one is what the app starts on */
  servings: { label: string; grams: number; typical?: boolean }[];
}

/** Plain water in a recipe (adds weight, and the little sodium tap water has). */
export const WATER = 'fdc_ndb-14411';

/** Vitamins heat destroys most, left out of cooked dishes. */
export const HEAT_SENSITIVE: readonly NutrientCode[] = [
  'vit_c_mg',
  'folate_ug',
  'b1_mg',
];

/**
 * A nutrient is only given when the ingredients missing it make up less
 * than this share of the recipe's weight (water aside), so a value is never
 * an undercount passed off as measured.
 */
export const MAX_MISSING_SHARE = 0.05;

/** What a stand-in ingredient counts for. */
const MACROS: readonly NutrientCode[] = [
  'kcal',
  'protein_g',
  'carbs_g',
  'fat_g',
];

/** When the recipes were last revised: their records' fetchedAt. */
export const RECIPES_RELEASE = new Date('2026-12-25T00:00:00Z');

/** An ingredient's values per 100 g (measured or label values only). */
export type IngredientValues = Map<string, NutrientValues>;

export interface RecipeResult {
  record: FoodRecord;
  /** Grams of each ingredient (as put in the pot) per 100 g of the dish */
  components: { ingredientId: string; grams: number }[];
}

const round4 = (n: number) => (n === 0 ? 0 : Number(n.toPrecision(4)));

/** The ingredients a recipe needs that aren't in `values`. */
export function missingIngredients(
  recipes: readonly Recipe[],
  values: IngredientValues,
) {
  const missing = new Set<string>();
  for (const r of recipes) {
    for (const i of r.ingredients) if (!values.has(i.food)) missing.add(i.food);
  }
  return [...missing].sort();
}

/** One recipe as a food record, with its components. */
export function recipeRecord(
  recipe: Recipe,
  values: IngredientValues,
): RecipeResult {
  const total = recipe.ingredients.reduce((t, i) => t + i.grams, 0);
  const cooked = total * recipe.yield;
  if (!(total > 0) || !(recipe.yield > 0) || !(recipe.yield <= 3)) {
    throw new Error(
      `Recipe ${recipe.id}: needs ingredients and a yield between 0 and 3`,
    );
  }
  const solids = recipe.ingredients.filter((i) => i.food !== WATER);
  const solidWeight = solids.reduce((t, i) => t + i.grams, 0);

  const nutrients: NutrientValues = {};
  for (const code of NUTRIENT_CODES) {
    if (recipe.cooked && HEAT_SENSITIVE.includes(code)) continue;
    let sum = 0;
    let missingWeight = 0;
    for (const i of recipe.ingredients) {
      const v =
        i.standIn && !MACROS.includes(code)
          ? undefined
          : values.get(i.food)?.[code];
      if (v === undefined) {
        if (i.food !== WATER) missingWeight += i.grams;
        continue;
      }
      sum += (v * i.grams * (i.concentrate ?? 1)) / 100;
    }
    if (solidWeight > 0 && missingWeight / solidWeight >= MAX_MISSING_SHARE)
      continue;
    nutrients[code] = round4((sum / cooked) * 100);
  }

  const components = [
    ...recipe.ingredients
      .reduce(
        (m, i) => m.set(i.food, (m.get(i.food) ?? 0) + i.grams),
        new Map<string, number>(),
      )
      .entries(),
  ].map(([ingredientId, grams]) => ({
    ingredientId,
    grams: round4((grams * 100) / cooked),
  }));

  return {
    record: {
      source: 'grit',
      externalId: recipe.id,
      fetchedAt: RECIPES_RELEASE,
      name: recipe.name,
      brand: null,
      kind: 'dish',
      category: recipe.category,
      // For people reading it; the amounts are in food_components
      ingredients: recipe.ingredients
        .map((i) => i.label + (i.standIn ? ` (counted as ${i.standIn})` : ''))
        .join(', '),
      countries: recipe.countries,
      servings: recipe.servings,
      nutrients,
      // Worked out from measured foods, as national tables do for their recipes
      basis: 'measured',
      names: recipe.names,
      quality: 0.7,
      verified: false,
    },
    components,
  };
}

/** A recipe's food id in the database. */
export const recipeFoodId = (recipe: Pick<Recipe, 'id'>) =>
  foodIdOf('grit', recipe.id);
