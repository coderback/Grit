import { round4 } from '../food/food-record';
import { checkLabel, type LabelCode, type Problem } from '../food/label-checks';

/**
 * Reading a nutrition panel (and optionally the ingredients) from photos
 * into a draft the user confirms (Phase 8.1). The model only transcribes;
 * the conversion to per 100 g and the checks are done here.
 */

export const LABEL_INSTRUCTIONS = `You read food package labels from photos.
Transcribe exactly what is printed; never estimate or fill in missing values.

From the nutrition panel:
- basis: which column you read. Prefer "per_100g" or "per_100ml" when the
  label has one; otherwise "per_serving". Use "none" if no nutrition table
  is readable.
- the values in that column: energy in kcal and/or kJ as printed, protein,
  carbohydrate (total, as printed), of which sugars, fat, of which
  saturates, fibre, salt in g, sodium in mg (convert g to mg only by
  multiplying by 1000). Null when a value isn't printed.
- servingLabel: the serving as printed ("1 bar", "2 biscuits", "1 cup"),
  without its weight; servingGrams: its weight in g or volume in ml.
- servingKcal: the energy of one serving in kcal, when the label has a
  per-serving column as well as the one you read; otherwise null.
- name and brand only if they are clearly printed on the photos.
From the ingredients photo, if there is one: the ingredients list as
printed, in its own language. Null otherwise.
readable: false if the photos aren't of a food label or are too blurry.`;

const num = { type: ['number', 'null'] } as const;
const str = { type: ['string', 'null'] } as const;

export const LABEL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    readable: { type: 'boolean' },
    basis: {
      type: 'string',
      enum: ['per_100g', 'per_100ml', 'per_serving', 'none'],
    },
    name: str,
    brand: str,
    servingLabel: str,
    servingGrams: num,
    servingKcal: num,
    energyKcal: num,
    energyKj: num,
    protein: num,
    carbs: num,
    sugars: num,
    fat: num,
    satFat: num,
    fibre: num,
    saltG: num,
    sodiumMg: num,
    ingredients: str,
  },
  required: [
    'readable',
    'basis',
    'name',
    'brand',
    'servingLabel',
    'servingGrams',
    'servingKcal',
    'energyKcal',
    'energyKj',
    'protein',
    'carbs',
    'sugars',
    'fat',
    'satFat',
    'fibre',
    'saltG',
    'sodiumMg',
    'ingredients',
  ],
} as const;

/** What the model returns (see LABEL_SCHEMA). */
export interface LabelReading {
  readable: boolean;
  basis: 'per_100g' | 'per_100ml' | 'per_serving' | 'none';
  name: string | null;
  brand: string | null;
  servingLabel: string | null;
  servingGrams: number | null;
  servingKcal: number | null;
  energyKcal: number | null;
  energyKj: number | null;
  protein: number | null;
  carbs: number | null;
  sugars: number | null;
  fat: number | null;
  satFat: number | null;
  fibre: number | null;
  saltG: number | null;
  sodiumMg: number | null;
  ingredients: string | null;
}

/** A reading turned into the draft the app shows for confirming. */
export interface LabelDraft {
  name: string | null;
  brand: string | null;
  servingLabel: string | null;
  servingGrams: number | null;
  servingKcal: number | null;
  /** Per 100 g; missing values are left out */
  nutrients: Partial<Record<LabelCode, number>>;
  ingredients: string | null;
  /** The checks it fails as read, so the app can point at them */
  problems: Problem[];
  /** The label only had a per-serving column, so values were scaled */
  scaledFromServing: boolean;
}

const KJ_PER_KCAL = 4.184;
// Sodium is 40% of salt by weight: 1 g of salt is 400 mg of sodium
const SODIUM_MG_PER_G_SALT = 400;

const finite = (n: number | null | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0;

/**
 * Per 100 g from what was read. A per-serving column is scaled by the
 * serving's weight; 100 ml is taken as 100 g (drinks are close to water).
 * Null when there are no usable values.
 */
export function toDraft(r: LabelReading): LabelDraft | null {
  if (!r.readable || r.basis === 'none') return null;
  const servingGrams =
    finite(r.servingGrams) && r.servingGrams > 0 ? r.servingGrams : null;
  const perServing = r.basis === 'per_serving';
  if (perServing && !servingGrams) return null;
  const scale = perServing ? 100 / servingGrams! : 1;
  const v = (n: number | null) => (finite(n) ? round4(n * scale) : undefined);

  const kcal = finite(r.energyKcal)
    ? r.energyKcal
    : finite(r.energyKj)
      ? r.energyKj / KJ_PER_KCAL
      : null;
  const sodium = finite(r.sodiumMg)
    ? r.sodiumMg
    : finite(r.saltG)
      ? r.saltG * SODIUM_MG_PER_G_SALT
      : null;

  const nutrients: Partial<Record<LabelCode, number>> = {};
  const set = (code: LabelCode, value: number | undefined) => {
    if (value !== undefined) nutrients[code] = value;
  };
  set('kcal', v(kcal));
  set('protein_g', v(r.protein));
  set('carbs_g', v(r.carbs));
  set('sugars_g', v(r.sugars));
  set('fat_g', v(r.fat));
  set('sat_fat_g', v(r.satFat));
  set('fibre_g', v(r.fibre));
  set('sodium_mg', v(sodium));
  if (nutrients.kcal === undefined) return null;

  // With only a per-serving column, the serving's energy is the column
  // itself, so it can't be checked against it
  const servingKcal = perServing
    ? null
    : finite(r.servingKcal)
      ? r.servingKcal
      : null;
  const text = (s: string | null, max: number) => {
    const t = s?.replace(/\s+/g, ' ').trim();
    return t ? t.slice(0, max) : null;
  };

  return {
    name: text(r.name, 200),
    brand: text(r.brand, 200),
    servingLabel: text(r.servingLabel, 120),
    servingGrams,
    servingKcal,
    nutrients,
    ingredients: text(r.ingredients, 4000),
    problems: checkLabel(nutrients, { grams: servingGrams, kcal: servingKcal }),
    scaledFromServing: perServing,
  };
}
