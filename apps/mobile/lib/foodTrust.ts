import type { NormalizedFood } from '@/hooks/useFoodLog';

/**
 * Adding products after a barcode miss, and how much to trust a food
 * (Phase 8). Pure helpers, so the screens stay thin and these are tested.
 */

/** The label's values the add form asks for, per 100 g. */
export const LABEL_FIELDS = [
  { key: 'kcal', label: 'Energy', unit: 'kcal', required: true },
  { key: 'protein_g', label: 'Protein', unit: 'g', required: true },
  { key: 'carbs_g', label: 'Carbs', unit: 'g', required: true },
  { key: 'sugars_g', label: 'of which sugars', unit: 'g', required: false },
  { key: 'fat_g', label: 'Fat', unit: 'g', required: true },
  { key: 'sat_fat_g', label: 'of which saturates', unit: 'g', required: false },
  { key: 'fibre_g', label: 'Fibre', unit: 'g', required: false },
  { key: 'sodium_mg', label: 'Sodium', unit: 'mg', required: false },
] as const;
export type LabelKey = (typeof LABEL_FIELDS)[number]['key'];
export type LabelValues = Partial<Record<LabelKey, number>>;

/** What the server read from the photos (POST /food/contribute/read). */
export interface LabelDraft {
  name: string | null;
  brand: string | null;
  servingLabel: string | null;
  servingGrams: number | null;
  servingKcal: number | null;
  nutrients: LabelValues;
  ingredients: string | null;
  problems: { code: string; message: string }[];
  scaledFromServing: boolean;
}

/** The add form, as typed. */
export interface LabelForm {
  name: string;
  brand: string;
  servingLabel: string;
  servingGrams: string;
  /** Kept from the reading, to check the serving against */
  servingKcal: number | null;
  values: Record<LabelKey, string>;
  ingredients: string;
}

const text = (n: number | null | undefined) => (n == null ? '' : String(Math.round(n * 10) / 10));

export function emptyForm(name = ''): LabelForm {
  return {
    name,
    brand: '',
    servingLabel: '',
    servingGrams: '',
    servingKcal: null,
    values: Object.fromEntries(LABEL_FIELDS.map((f) => [f.key, ''])) as Record<LabelKey, string>,
    ingredients: '',
  };
}

/** A reading as a form to confirm, keeping anything the user already typed. */
export function formFromDraft(draft: LabelDraft, typed: LabelForm = emptyForm()): LabelForm {
  return {
    name: typed.name.trim() || draft.name || '',
    brand: typed.brand.trim() || draft.brand || '',
    servingLabel: draft.servingLabel ?? '',
    servingGrams: text(draft.servingGrams),
    servingKcal: draft.servingKcal,
    values: Object.fromEntries(LABEL_FIELDS.map((f) => [f.key, text(draft.nutrients[f.key])])) as Record<LabelKey, string>,
    ingredients: draft.ingredients ?? '',
  };
}

/** A decimal as typed ("12,5" too), or undefined when empty or not a number. */
export function parseNumber(s: string): number | undefined {
  const t = s.trim().replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** Energy, protein, carbs and fat are always given. */
export type ConfirmedValues = LabelValues & { kcal: number; protein_g: number; carbs_g: number; fat_g: number };

export type FormCheck = { ok: true; values: ConfirmedValues } | { ok: false; message: string };

/** Whether the form can be sent: a name, and energy, protein, carbs and fat. */
export function checkForm(form: LabelForm): FormCheck {
  if (form.name.trim().length < 2) return { ok: false, message: "Add the product's name." };
  const values: LabelValues = {};
  const missing: string[] = [];
  for (const f of LABEL_FIELDS) {
    const n = parseNumber(form.values[f.key]);
    if (n === undefined) {
      if (f.required) missing.push(f.label.toLowerCase());
      continue;
    }
    values[f.key] = n;
  }
  if (missing.length) {
    return { ok: false, message: `Add the ${missing.join(', ')} per 100 g from the label.` };
  }
  return { ok: true, values: values as ConfirmedValues };
}

/** The body for POST /food/contribute. */
export function contributePayload(
  barcode: string,
  form: LabelForm,
  values: LabelValues,
  opts: { shareOff: boolean; country?: string },
) {
  const grams = parseNumber(form.servingGrams);
  return {
    barcode,
    name: form.name.trim(),
    brand: form.brand.trim() || undefined,
    servingLabel: grams && form.servingLabel.trim() ? form.servingLabel.trim() : undefined,
    servingGrams: grams || undefined,
    servingKcal: grams && form.servingKcal != null ? form.servingKcal : undefined,
    nutrients: values,
    ingredients: form.ingredients.trim() || undefined,
    shareOff: opts.shareOff,
    country: opts.country,
  };
}

export type ContributionOutcome = 'added' | 'updated' | 'verified' | 'agreed' | 'differs' | 'failed';

export interface ContributionResult {
  outcome: ContributionOutcome;
  problems: { code: string; message: string }[];
  food: NormalizedFood | null;
  held: boolean;
}

/** What to tell the user after sending a label. */
export function outcomeMessage(r: Pick<ContributionResult, 'outcome' | 'held'>): string {
  switch (r.outcome) {
    case 'added':
      return "Thanks! It's in GRIT now, marked unverified until someone else checks the label.";
    case 'updated':
      return 'Thanks! Your product is updated.';
    case 'verified':
      return "Thanks! Your label matches, so it's now verified for everyone.";
    case 'agreed':
      return 'Thanks! Your label matches what GRIT has.';
    case 'differs':
      return r.held
        ? "Thanks. Your label doesn't match GRIT's numbers, so they're hidden from search until someone checks them."
        : "Thanks. Your label doesn't match GRIT's numbers, so we've flagged them for a check.";
    case 'failed':
      return "Some numbers don't add up. Check them against the label, or log it just for you.";
  }
}

/**
 * A food made from the form, to log just for this user (no database food):
 * per 100 g with the label's serving, so the log sheet's serving picker works.
 */
export function labelFood(barcode: string, form: LabelForm, values: LabelValues): NormalizedFood {
  const grams = parseNumber(form.servingGrams);
  return {
    offId: `label:${barcode}`,
    name: form.name.trim() || 'Product',
    brand: form.brand.trim() || null,
    barcode,
    calories: values.kcal ?? 0,
    proteinG: values.protein_g ?? 0,
    carbsG: values.carbs_g ?? 0,
    fatG: values.fat_g ?? 0,
    servingQty: grams || 100,
    servingUnit: 'g',
    imageUrl: null,
    servings: grams ? [{ label: form.servingLabel.trim() || '1 serving', grams, typical: true }] : [],
  };
}

/** A product a GRIT user added that nobody has checked yet. */
export function isUnverifiedUserFood(food: Pick<NormalizedFood, 'source' | 'verified'> | null | undefined) {
  return food?.source === 'user' && food.verified !== true;
}

/** "92% of this week's logs are verified", or null with nothing logged. */
export function verifiedShareText(logs: number | undefined, verifiedLogs: number | undefined): string | null {
  if (!logs || verifiedLogs == null) return null;
  const pct = Math.round((verifiedLogs / logs) * 100);
  return `${pct}% of this week's logs are verified`;
}

export const REPORT_REASONS = [
  { reason: 'wrong_values', label: 'The numbers are wrong' },
  { reason: 'wrong_product', label: "It's a different product" },
  { reason: 'not_food', label: "It isn't food" },
] as const;
