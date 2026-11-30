import { MAX_PER_100G, type NutrientCode } from './nutrients';

/**
 * Automatic checks on a nutrition label a user read in (Phase 8.1), and
 * whether two readings of the same label agree.
 *
 * A product that fails a check is never shown to other users; the person
 * who added it can fix the numbers or log it just for themselves.
 */

/** The nutrients a label gives, per 100 g. */
export const LABEL_CODES = [
  'kcal',
  'protein_g',
  'carbs_g',
  'sugars_g',
  'fat_g',
  'sat_fat_g',
  'fibre_g',
  'sodium_mg',
] as const satisfies readonly NutrientCode[];
export type LabelCode = (typeof LABEL_CODES)[number];

/** Per 100 g. Energy, protein, carbs and fat are required. */
export type LabelValues = Partial<Record<LabelCode, number>> & {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};

export interface LabelServing {
  grams?: number | null;
  /** The label's energy for one serving, when it has a serving column */
  kcal?: number | null;
}

export type ProblemCode =
  | 'energy'
  | 'limits'
  | 'macros_total'
  | 'sugars'
  | 'sat_fat'
  | 'serving_size'
  | 'serving_energy';

export interface Problem {
  code: ProblemCode;
  message: string;
}

// How far the label's energy may be from what its macros add up to
export const ENERGY_TOLERANCE = 0.15;
// ...or this many kcal, for foods with almost none (a diet drink's 0.3 kcal)
export const ENERGY_FLOOR_KCAL = 10;
// The largest single serving the checks accept, in grams
export const MAX_SERVING_G = 2000;

/** Whether `a` is within `relative` of `b`, or within `absolute` of it. */
export function close(
  a: number,
  b: number,
  relative: number,
  absolute: number,
) {
  return Math.abs(a - b) <= Math.max(relative * Math.max(a, b), absolute);
}

/**
 * Energy from the macros: 4 kcal per g of protein and carbs, 9 per g of fat.
 * Labels that count fibre (2 kcal/g, EU style) or not (US style) both pass:
 * the closer of the two is used.
 */
export function energyFromMacros(v: Partial<Record<LabelCode, number>>) {
  const base =
    4 * (v.protein_g ?? 0) + 4 * (v.carbs_g ?? 0) + 9 * (v.fat_g ?? 0);
  return { base, withFibre: base + 2 * (v.fibre_g ?? 0) };
}

const label = (code: LabelCode) =>
  ({
    kcal: 'energy',
    protein_g: 'protein',
    carbs_g: 'carbs',
    sugars_g: 'sugars',
    fat_g: 'fat',
    sat_fat_g: 'saturated fat',
    fibre_g: 'fibre',
    sodium_mg: 'sodium',
  })[code];

/** The checks a reading fails; empty when it passes. */
export function checkLabel(
  values: Partial<Record<LabelCode, number>>,
  serving: LabelServing = {},
): Problem[] {
  const problems: Problem[] = [];

  const out = LABEL_CODES.filter((code) => {
    const v = values[code];
    return (
      v !== undefined &&
      (!Number.isFinite(v) || v < 0 || v > MAX_PER_100G[code])
    );
  });
  if (out.length) {
    problems.push({
      code: 'limits',
      message: `These can't be right for 100 g: ${out.map(label).join(', ')}.`,
    });
  }

  const p = values.protein_g ?? 0;
  const c = values.carbs_g ?? 0;
  const f = values.fat_g ?? 0;
  if (p + c + f > 102) {
    problems.push({
      code: 'macros_total',
      message: 'Protein, carbs and fat add up to more than 100 g in 100 g.',
    });
  }
  if (values.sugars_g !== undefined && values.sugars_g > c + 0.5) {
    problems.push({
      code: 'sugars',
      message: 'Sugars are more than the carbs they are part of.',
    });
  }
  if (values.sat_fat_g !== undefined && values.sat_fat_g > f + 0.5) {
    problems.push({
      code: 'sat_fat',
      message: 'Saturated fat is more than the fat it is part of.',
    });
  }

  const kcal = values.kcal;
  if (kcal !== undefined && Number.isFinite(kcal)) {
    const { base, withFibre } = energyFromMacros(values);
    const ok = [base, withFibre].some((e) =>
      close(kcal, e, ENERGY_TOLERANCE, ENERGY_FLOOR_KCAL),
    );
    if (!ok) {
      problems.push({
        code: 'energy',
        message: `${round(kcal)} kcal doesn't match the macros, which add up to about ${round(base)} kcal. Check energy, protein, carbs and fat.`,
      });
    }
  }

  const grams = serving.grams;
  if (grams != null) {
    if (!(grams > 0 && grams <= MAX_SERVING_G)) {
      problems.push({
        code: 'serving_size',
        message: `A serving of ${round(grams)} g can't be right.`,
      });
    } else if (serving.kcal != null && kcal !== undefined) {
      const expected = (kcal * grams) / 100;
      if (!close(serving.kcal, expected, ENERGY_TOLERANCE, 5)) {
        problems.push({
          code: 'serving_energy',
          message: `A ${round(grams)} g serving should have about ${round(expected)} kcal, not ${round(serving.kcal)}. Check the serving size.`,
        });
      }
    }
  }

  return problems;
}

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Whether two readings of a label agree: energy within 10% (or 10 kcal) and
 * protein, carbs and fat each within 10% (or 1.5 g).
 */
export function readingsAgree(
  a: Partial<Record<LabelCode, number>>,
  b: Partial<Record<LabelCode, number>>,
) {
  if (a.kcal === undefined || b.kcal === undefined) return false;
  if (!close(a.kcal, b.kcal, 0.1, 10)) return false;
  return (['protein_g', 'carbs_g', 'fat_g'] as const).every((code) =>
    close(a[code] ?? 0, b[code] ?? 0, 0.1, 1.5),
  );
}
