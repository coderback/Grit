/**
 * Works out likely vitamins and minerals for a packaged food whose label
 * leaves them out, from its ingredients list and macros. Always a range.
 *
 * Trained on US labels by `ml/micronutrients`; only the nutrients that passed
 * its test are in the model file, and it doesn't answer when unsure. Its
 * accuracy report is `ml/reports/micronutrients.md`. The Python side reads
 * ingredients the same way: `__fixtures__/micronutrients.json` holds its
 * answers, so the tests catch the two drifting apart.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { round4 } from './food-record';
import { plausible, type NutrientCode, type NutrientValues } from './nutrients';

export interface Estimate {
  amount: number;
  low: number;
  high: number;
}
export type Estimates = Partial<Record<NutrientCode, Estimate>>;

interface Forest {
  /** Column x 2, plus 1 if a blank goes left; -1 where a tree ends */
  f: number[];
  /** A split's threshold, or an end's value */
  v: number[];
  /** How far on a split's right side starts; its left side is next */
  r: number[];
}

interface MicronutrientModel {
  released: string;
  scale: number;
  minRead: number;
  macros: NutrientCode[];
  terms: string[];
  words: string[];
  nutrients: Partial<
    Record<
      NutrientCode,
      {
        daily: number;
        widest: number;
        middle: Forest;
        low: Forest;
        high: Forest;
      }
    >
  >;
}

const MODEL_FILE = join(__dirname, '../../data/micronutrients.json');
let loaded: {
  model: MicronutrientModel;
  columns: Map<string, number>;
  known: Set<string>;
} | null = null;

export function micronutrientModel() {
  if (!loaded) {
    const model = JSON.parse(
      readFileSync(MODEL_FILE, 'utf8'),
    ) as MicronutrientModel;
    loaded = {
      model,
      columns: new Map(
        [...model.macros, ...model.terms].map((name, i) => [name, i]),
      ),
      known: new Set(model.words),
    };
  }
  return loaded;
}

// ── Reading an ingredients list ─────────────────────────────────────────────

// Each ingredient is about this much of the one before it
const NEXT = 0.7;
const MINOR = 0.01;
const MAX_LENGTH = 5000;

// Everything from here on is an allergy warning, not an ingredient
const WARNING =
  /\b(?:contains?\s*:|contains (?:milk|wheat|soy|egg|tree|peanut|fish|shellfish|sesame)|may contain(?! one or more)|allergen|allergy|manufactured (?:in|on)|produced in|made in a|packed in a facility)/g;
const TWO_PERCENT =
  /(?:\b(?:contains?|with|and)\s+)?(?:\b(?:less than|no more than|under)\s*(?:[12](?:\.0)?|two|one)\s*(?:%|percent)(?:\s*or less)?|(?<![\d.])(?:[12](?:\.0)?|\btwo|\bone)\s*(?:%|percent)\s*or less)(?:\s*of)?(?:\s*(?:each )?(?:of )?(?:the )?following)?(?:\s*ingredients)?/;
// Not "2% milk" or "70% cocoa", which say what the ingredient is
const PERCENT =
  /(\d+(?:[.,]\d+)?)\s*%(?!\s*(?:milk|reduced|low|lean|fat|cacao|cocoa|juice|whole))/;
const WORD = /[a-z][a-z0-9]*/;
const WORDS = /[a-z][a-z0-9]*/g;
const DIGIT = /[0-9]/;
// Say how it was grown or cut, not what it is
const SKIP = new Set(
  (
    'a an and or of the in with from for to as by organic natural pure fresh ingredients ingredient ' +
    'contains contain added each less than following one more may non gmo certified'
  ).split(' '),
);

interface Item {
  text: string;
  minor: boolean;
  parts: Item[];
}
interface Share {
  words: string[];
  share: number;
}

const clean = (text: string) =>
  Array.from(text)
    .slice(0, MAX_LENGTH)
    .join('')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '');

const wordsOf = (text: string) =>
  (clean(text).match(WORDS) ?? []).filter((w) => !SKIP.has(w));

function tree(text: string): Item[] {
  const root: Item[] = [];
  const stack = [root];
  const minor = [false];
  let start = 0;

  const close = (end: number) => {
    let piece = text.slice(start, end);
    const items = stack[stack.length - 1];
    const found = TWO_PERCENT.exec(piece);
    if (found) {
      minor[minor.length - 1] = true;
      const before = piece.slice(0, found.index);
      piece = piece.slice(found.index + found[0].length);
      if (wordsOf(before).length) {
        items.push({ text: before, minor: false, parts: [] });
      }
    }
    if (stack.length > 1 && PERCENT.test(piece) && !WORD.test(piece)) {
      // "oats (12%)" is about the oats
      const outer = stack[stack.length - 2];
      outer[outer.length - 1].text += ' ' + piece;
    } else if (wordsOf(piece).length) {
      items.push({ text: piece, minor: minor[minor.length - 1], parts: [] });
    }
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if ('([{'.includes(c)) {
      close(i);
      const items = stack[stack.length - 1];
      // "(wheat, water)" with nothing before it
      if (!items.length) {
        items.push({ text: '', minor: minor[minor.length - 1], parts: [] });
      }
      stack.push(items[items.length - 1].parts);
      minor.push(false);
      start = i + 1;
    } else if (')]}'.includes(c)) {
      close(i);
      if (stack.length > 1) {
        stack.pop();
        minor.pop();
      }
      start = i + 1;
    } else if (
      ';:'.includes(c) ||
      (',.'.includes(c) &&
        !(DIGIT.test(text[i - 1] ?? '') && DIGIT.test(text[i + 1] ?? '')))
    ) {
      close(i);
      start = i + 1;
    }
  }
  close(text.length);
  return root;
}

function share(items: Item[], whole: number, out: Share[]) {
  const stated = items.map((it) => {
    const p = PERCENT.exec(it.text);
    const value = p ? parseFloat(p[1].replace(',', '.')) / 100 : null;
    return value !== null && value < 1 ? value : null;
  });
  let rank = 0;
  const weights = items.map((it, i) => {
    const weight = stated[i] !== null || it.minor ? 0 : Math.pow(NEXT, rank);
    if (!it.minor) rank++;
    return weight;
  });
  const fixed = stated.reduce<number>((sum, s) => sum + (s ?? 0), 0);
  const scale = fixed > 1 ? 1 / fixed : 1;
  const left = Math.max(0, 1 - fixed * scale);
  const total = weights.reduce((sum, w) => sum + w, 0);
  items.forEach((it, i) => {
    const s = stated[i];
    let part: number;
    if (s !== null) part = s * scale;
    else if (it.minor) part = MINOR;
    else part = total ? (left * weights[i]) / total : 0;
    out.push({ words: wordsOf(it.text), share: part * whole });
    if (it.parts.length) share(it.parts, part * whole, out);
  });
}

/** Each ingredient's words and its rough share of the product, 0 to 1. */
export function ingredientShares(ingredients: string): Share[] {
  let text = clean(ingredients);
  for (const warning of text.matchAll(WARNING)) {
    const before = text.slice(0, warning.index);
    // "vegetable oil (may contain soybean oil)" isn't a warning
    if (
      wordsOf(before).length &&
      before.split('(').length <= before.split(')').length
    ) {
      text = before;
      break;
    }
  }
  const out: Share[] = [];
  share(tree(text), 1, out);
  return out.filter((s) => s.words.length > 0);
}

// ── Estimating ──────────────────────────────────────────────────────────────

function run(forest: Forest, x: Float64Array): number {
  const { f, v, r } = forest;
  let total = 0;
  let start = 0;
  while (start < f.length) {
    let at = start;
    while (f[at] >= 0) {
      const value = x[f[at] >> 1];
      const left = Number.isNaN(value) ? (f[at] & 1) === 1 : value <= v[at];
      at += left ? 1 : r[at];
    }
    total += v[at];
    // To the next tree: every split adds one more end to find
    for (let open = 1; open > 0; start++) open += f[start] >= 0 ? 1 : -1;
  }
  return total;
}

/**
 * Likely amounts per 100 g of the nutrients the label leaves out. Empty
 * without an ingredients list it can read, or the four main macros.
 */
export function estimateMicronutrients(food: {
  name: string;
  ingredients: string | null;
  nutrients: NutrientValues;
}): Estimates {
  const { nutrients } = food;
  if (
    !food.ingredients ||
    nutrients.kcal === undefined ||
    nutrients.protein_g === undefined ||
    nutrients.carbs_g === undefined ||
    nutrients.fat_g === undefined
  ) {
    return {};
  }
  const { model, columns, known } = micronutrientModel();
  const items = ingredientShares(food.ingredients);
  const whole = items.reduce((sum, s) => sum + s.share, 0);
  const read = items.reduce(
    (sum, s) =>
      sum +
      (s.share * s.words.filter((w) => known.has(w)).length) / s.words.length,
    0,
  );
  if (!whole || read / whole < model.minRead) return {};

  const x = new Float64Array(columns.size);
  model.macros.forEach((code, i) => (x[i] = nutrients[code] ?? NaN));
  const add = (term: string, amount: number) => {
    const i = columns.get(term);
    if (i !== undefined) x[i] += amount;
  };
  for (const s of items) {
    const pairs = s.words.slice(1).map((w, i) => `${s.words[i]} ${w}`);
    for (const term of new Set([...s.words, ...pairs])) add(term, s.share);
  }
  for (const w of new Set(wordsOf(food.name))) add(`n:${w}`, 1);

  const out: Estimates = {};
  for (const [key, m] of Object.entries(model.nutrients)) {
    const code = key as NutrientCode;
    if (nutrients[code] !== undefined) continue;
    const per100 = (forest: Forest) =>
      (Math.max(0, Math.expm1(run(forest, x))) * m.daily) / model.scale;
    const amount = per100(m.middle);
    const low = Math.min(per100(m.low), amount);
    const high = Math.max(per100(m.high), amount);
    const floor = m.daily / model.scale;
    // Too unsure to be worth showing
    if (Math.log((high + floor) / (low + floor)) > m.widest) continue;
    if (plausible(code, high) === undefined) continue;
    out[code] = {
      amount: round4(amount),
      low: round4(low),
      high: round4(high),
    };
  }
  return out;
}
