import { readFileSync } from 'fs';
import { join } from 'path';
import type { FoodRecord } from './record';

/**
 * The portion each generic food starts on: how much people really eat of it
 * at one go, worked out from US food diaries by `ml/portions` (see
 * `ml/reports/portion-defaults.md`). Grams by source and externalId; a food
 * that isn't listed keeps its source's own default.
 */
export type Portions = Record<string, Record<string, number>>;

export const PORTIONS_FILE = join(__dirname, '..', 'data', 'portions.json');

let shipped: Portions | undefined;
export function shippedPortions(): Portions {
  shipped ??= (
    JSON.parse(readFileSync(PORTIONS_FILE, 'utf8')) as { portions: Portions }
  ).portions;
  return shipped;
}

/** What a portion that isn't close to a household measure is called. */
export const TYPICAL_PORTION = 'typical portion';

// A measure is used when it's within 10% of the portion
const CLOSE = Math.log(1.1);
// How many of a measure can be a portion, simplest first
const COUNTS = [1, 2, 0.5, 3];
// Measures that read well in the plural ("2 slices", not "2 mediums"), and
// the ones people halve
const COUNTED =
  /\b(bagel|bar|biscuit|burrito|cookie|cracker|cup|egg|egg white|fillet|link|muffin|nugget|pancake|patty|piece|roll|sandwich|sausage|scoop|slice|strip|taco|tamale|tbsp|tortilla|tsp|waffle|wing)$/i;
const HALVED = /\b(cup|fruit|sandwich|steak)$/i;

/** "1 slice, thin" × 2 → "2 slices, thin"; "1 fruit" × 0.5 → "1/2 fruit". */
export function multiple(label: string, count: number): string | null {
  if (count === 1) return label;
  // The measure, then anything after a comma or bracket
  const m = /^1 ([^,(\d]*[a-z])((?:,| \().*)?$/i.exec(label);
  if (!m || /\byield\b/i.test(label)) return null;
  const [, unit, rest = ''] = m;
  if (count < 1) return HALVED.test(unit) ? `1/2 ${unit}${rest}` : null;
  return COUNTED.test(unit) ? `${count} ${plural(unit)}${rest}` : null;
}

function plural(unit: string) {
  if (/\b(tbsp|tsp)$/i.test(unit)) return unit;
  if (/ch$/i.test(unit)) return `${unit}es`;
  if (/[^aeiou]y$/i.test(unit)) return `${unit.slice(0, -1)}ies`;
  return `${unit}s`;
}

/** The household measure a portion amounts to, if one is close. */
function measureOf(
  servings: readonly { label: string; grams: number }[],
  grams: number,
) {
  for (const count of COUNTS) {
    let best: { label: string; grams: number; off: number } | undefined;
    for (const s of servings) {
      if (!(s.grams > 0)) continue;
      const off = Math.abs(Math.log((s.grams * count) / grams));
      if (off > CLOSE || (best && off >= best.off)) continue;
      const label = multiple(s.label, count);
      if (label) best = { label, grams: s.grams * count, off };
    }
    if (best) return { label: best.label, grams: best.grams };
  }
  return undefined;
}

/** Survey shorthand for "not further specified", which means nothing here. */
const withoutNfs = (label: string) => label.replace(/, NFS$/, '');

/** The food with `grams` as the portion it starts on. */
export function withPortion(record: FoodRecord, grams: number): FoodRecord {
  const servings = (record.servings ?? [])
    // The survey's "Quantity not specified" was USDA's own guess at this
    .filter(
      (s) =>
        !(record.externalId.startsWith('fndds:') && s.label === '1 serving'),
    )
    .map((s) => ({ ...s, label: withoutNfs(s.label), typical: false }));
  const portion = measureOf(servings, grams) ?? {
    label: TYPICAL_PORTION,
    grams,
  };
  const own = servings.find((s) => s.label === portion.label);
  if (own) own.typical = true;
  else servings.unshift({ ...portion, typical: true });
  return { ...record, servings };
}

/** The records, each starting on its portion if there is one. */
export async function* withPortions(
  records: AsyncIterable<FoodRecord>,
  portions: Portions = shippedPortions(),
): AsyncGenerator<FoodRecord> {
  for await (const r of records) {
    const grams = portions[r.source]?.[r.externalId];
    yield grams ? withPortion(r, grams) : r;
  }
}
