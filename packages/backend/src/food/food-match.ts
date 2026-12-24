import { searchKey } from './food-text';
import { synonymsOf } from './synonyms';

/**
 * How well a food's name fits what someone typed. Spelling alone puts "Steak
 * sauce" first for "steak"; this reads names the way food tables write them:
 *
 * - "Bread, white, sliced" is bread, and what follows describes it. So the
 *   words before the first comma (or "with", "in", "made") matter most, and
 *   any that weren't asked for usually make it another food.
 * - Some words say nothing new ("NFS", "average", "drained"), and some change
 *   the food wherever they are ("powder", "low fat", "sauce").
 * - Meat, fish, rice and the like are eaten cooked, so "raw" isn't what
 *   someone logging them means.
 *
 * The weights were set on practice phrases and checked on others: see
 * ml/reports/name-matcher.md.
 */

/** What the AI read for an item, per 100 g. */
export interface Reading {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MatchFood {
  name: string;
  brand?: string | null;
  /** Its other names, in any language */
  names?: readonly string[];
  per100?: Reading;
}

const set = (words: string) => new Set(words.split(/\s+/).filter(Boolean));

/** Words that don't make it a different food. */
const NEUTRAL = set(`
  nf nfs ns average plain regular type variety unspecified all assorted
  fresh whole homemade commercial commercially prepared ready eat eaten retail
  include includes including food other purpose with without and or of the in
  from to a as made by for on at not no added only edible portion flesh
  cooked boiled drained water salted unsalted salt skin skinless boneless bone
  peeled unpeeled raw medium large small size standard traditional purchased
  bought restaurant fast brewed usda solid pan oven grade approx weighed fluid
  enriched unenriched fortified vitamin d common classic original each per
  year round white ripe mature seedless natural`);

/** Words that make it something else, wherever they are in the name. */
const CHANGES = set(`
  powder powdered dry dried dehydrated flour mix sauce soup dressing filling
  filled stuffing stuffed bar roll stick bit chip crisp dough batter battered
  breaded coated covered candied glazed pickled smoked canned tinned condensed
  concentrate frozen infant baby babyfood toddler junior strained substitute
  imitation meatless vegetarian vegan light lite low reduced diet free fatfree
  nonfat skimmed skim lowfat lower less half flavour flavor flavoured flavored
  chocolate sweetened syrup drink spread paste puree sandwich burger pie cake
  pudding cracker biscuit casserole stew curry gravy yolk fat offal liver
  giblet tartare sprouted seed leaf unripe ice dip relish topping jelly jam
  creamed yeast extract essence gluten lactose wild instant undiluted
  unprepared uncooked unheated unpopped pregelatinized puffed canape spicy
  honey vanilla herb garlic cinnamon`);

/** Foods in their own right: one nobody mentioned makes it another dish. */
const FOODS = set(`
  beef pork chicken fish cheese bread lamb bean turkey salad cereal potato rice
  milk juice egg veal pizza nut oil cream formula coffee yogurt yoghurt yogourt
  pea squash fruit corn chocolate carrot cabbage ham pastry butter spinach
  noodle tea vegetable macaroni broccoli apple tomato pepper pancake salmon
  mushroom onion duck cauliflower pineapple margarine peanut bacon tofu shrimp
  prawn grapefruit goose tuna meat berry orange lettuce rye oat nut raisin cocoa
  apricot peach wine melon pumpkin turnip kale haddock herring lentil kidney
  lemon beet chickpea sugar pasta spaghetti plum mustard mayonnaise grape
  eggplant barley coconut banana cherry pickle almond avocado cranberry leek
  mango strawberry celery cola sausage papaya millet crab lobster semolina
  soybean soy seafood ketchup granola oatmeal honey pesto guacamole ginger mint`);

/** Shelves of a food table: "Cheese, mozzarella" is mozzarella. */
const SHELVES = set(`
  bread cheese cereal ready to eat nut seed fish crustacean mollusk beverage
  alcoholic drink fruit vegetable spice herb candy sweet snack grain soft carbonated beef
  pork lamb veal meat game sausage fast food finfish
  shellfish poultry legume pulse curry french`);

/**
 * Shelves for made dishes: "Soup, pho" is pho, but "Soup, tomato" isn't
 * tomato, so these only count before a word that isn't a food by itself.
 */
const DISH_SHELVES = set(`
  soup sauce coffee tea cake cookie biscuit candy salad sandwich pie pastry
  stew dessert pudding restaurant wine beer`);

/** Foods that are cooked before they're eaten. */
const COOKED = set(`
  beef pork lamb mutton veal goat venison chicken turkey duck goose mince steak
  bacon sausage gammon ham rib brisket fish salmon cod haddock tuna trout
  mackerel tilapia catfish prawn shrimp crab lobster mussel squid egg rice
  pasta spaghetti macaroni noodle potato yam cassava plantain bean lentil
  chickpea quinoa couscous bulgur oat porridge aubergine eggplant courgette
  zucchini pumpkin squash asparagus leek broccoli cauliflower cabbage pea corn
  sweetcorn okra liver kidney burger patty parsnip swede sprout`);

/** Cooking words: which one was used only matters if it was asked for. */
const COOKING = set(`
  baked grilled broiled roasted roast fried steamed poached stewed braised
  microwaved sauteed simmered barbecued rotisserie toasted reheated heated
  boiled cooked scrambled mashed`);

/** Said about a food without changing which one it is. */
const PASSING = set(`
  plain fresh homemade home regular normal ordinary natural whole cooked some
  bowl cup glass slice piece plate`);

/** Phrases about salt, fat or skin that would read as changes word by word. */
const ASIDES =
  /\bmeat (only|and skin)\b|\b(no|without|with|not) (added |any )?(fat|salt|sugar|oil)( added)?( in cooking)?\b|\b(fat|oil|butter|margarine)( not)? (added|used)( in cooking)?\b|\bns as to [a-z ]*|\bin (un)?salted water\b|\b[\d.]+ ?ug( added)? vitamin d\b|\b(skin|fat|bone|lean)( only| and fat)? (not )?(eaten|removed)\b/g;

/** "tomatoes" and "tomato", "berries" and "berry" as one word. */
export function singular(w: string): string {
  if (w.length <= 3) return w;
  if (w === 'leaves') return 'leaf';
  if (w.endsWith('ies')) return w.length > 4 ? `${w.slice(0, -3)}y` : w;
  if (w.endsWith('oes')) return w.slice(0, -2);
  if (/(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

const wordsOf = (text: string) =>
  searchKey(text.replace(/['’]/g, '')).split(' ').filter(Boolean).map(singular);

/**
 * One letter wrong (or two swapped) in a word of 5, two in a word of 8 or
 * more.
 */
function misspelt(a: string, b: string): boolean {
  const longest = Math.max(a.length, b.length);
  const allowed = longest >= 8 ? 2 : longest >= 5 ? 1 : 0;
  if (!allowed || a[0] !== b[0] || Math.abs(a.length - b.length) > allowed) {
    return false;
  }
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        next[j] = Math.min(next[j], before[j - 2] + 1);
      }
    }
    before = row;
    row = next;
  }
  return row[b.length] <= allowed;
}

export interface FoodQuery {
  /** Each word with its synonyms, and how much it matters */
  words: { forms: string[]; weight: number }[];
  asked: Set<string>;
  /** Cooking words asked for */
  cooking: string[];
  /** Whether "raw" isn't what's meant */
  cooked: boolean;
  /** The last word may still be being typed */
  typing: boolean;
}

export function foodQuery(text: string, typing = true): FoodQuery {
  const words = [...new Set(wordsOf(text))].filter(
    (w) => !/^(a|an|the|of|with|and|in|on|some|my|for)$/.test(w),
  );
  const content = words.filter((w) => !PASSING.has(w) && !COOKING.has(w));
  const list = words.map((w) => ({
    forms: [w, ...synonymsOf(w).map(singular)],
    weight:
      !content.length || content.includes(w) ? 1 : COOKING.has(w) ? 0.6 : 0.2,
  }));
  const asked = new Set(list.flatMap((w) => w.forms));
  const cooking = words.filter((w) => COOKING.has(w));
  return {
    words: list,
    asked,
    cooking,
    cooked:
      !asked.has('raw') &&
      (cooking.length > 0 || words.some((w) => COOKED.has(w))),
    typing,
  };
}

/** Words that end a food's name and start what's in it or done to it. */
const JOINING = /\b(?:with|in|made|from|without|topped|filled)\b/i;
const BREAKS = new RegExp(`[,;:()]|${JOINING.source}`, 'i');

interface Parts {
  head: string[];
  rest: string[];
  brand: boolean;
  /** What passing over a shelf costs */
  shelf: number;
}

/**
 * A name's words: what it is, then what describes it. A shelf nobody asked
 * for ("Bread" in "Bread, sourdough") is passed over.
 */
export function nameParts(
  name: string,
  asked: ReadonlySet<string> = new Set(),
): Parts {
  let segments = name
    .split(BREAKS)
    .map((s) => s.trim())
    .filter(Boolean);
  // "WENDY'S, french fries": the first part is a brand
  const brand =
    segments.length > 1 &&
    /[A-Z]{3}/.test(segments[0]) &&
    segments[0] === segments[0].toUpperCase();
  if (brand) segments = segments.slice(1);
  // Only what comes before "with" or "made" can name the food
  const naming = name.split(JOINING)[0].split(/[,;:()]/).length;
  const wanted = segments
    .slice(0, naming)
    .findIndex((s) => wordsOf(s).some((w) => asked.has(w)));
  const before = segments.slice(0, Math.max(0, wanted)).flatMap(wordsOf);
  const dish =
    wanted > 0 &&
    wordsOf(segments[wanted]).every(
      (w) => !asked.has(w) || (!FOODS.has(w) && !COOKED.has(w)),
    );
  let shelf = 0;
  if (before.length && before.every((w) => !asked.has(w))) {
    if (before.every((w) => SHELVES.has(w))) shelf = 0.05;
    else if (
      dish &&
      before.every((w) => SHELVES.has(w) || DISH_SHELVES.has(w))
    ) {
      shelf = 0.15;
    }
  }
  if (shelf) segments = segments.slice(wanted);
  const first = segments[0] ?? '';
  const tail = name
    .slice(name.indexOf(first) + first.length)
    .toLowerCase()
    .replace(/[,;:()/]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(ASIDES, ' ');
  return { head: wordsOf(first), rest: wordsOf(tail), brand, shelf };
}

export interface Fit {
  /** About 1.25 for the food itself; under 0.5 is usually another food */
  score: number;
  /** Every word that matters is in the name */
  complete: boolean;
  /** At least one word is */
  related: boolean;
  /** How far its contents are from the reading's; 0 without one */
  gap: number;
}

function nameFit(q: FoodQuery, name: string): Omit<Fit, 'gap'> {
  const { head, rest, brand, shelf } = nameParts(name, q.asked);
  const inHead = new Set(head);
  const list = [...new Set([...head, ...rest])];
  const all = new Set(list);
  // The name's words the query accounts for
  const used = new Set<string>();
  const total = q.words.reduce((s, w) => s + w.weight, 0) || 1;
  let found = 0;
  let foundInHead = 0;
  let complete = true;

  const pair = (a: string[], joined: string) => {
    const i = a.findIndex((w, n) => n > 0 && a[n - 1] + w === joined);
    return i > 0 ? [a[i - 1], a[i]] : null;
  };
  const queryWords = q.words.map((w) => w.forms[0]);
  q.words.forEach(({ forms, weight }, n) => {
    let hits = list.filter((w) => forms.includes(w));
    let worth = 1;
    if (!hits.length) {
      // "cornflakes" for "corn flakes", either way round
      const joined =
        pair([...head, ...rest], forms[0]) ??
        [queryWords[n - 1] + forms[0], forms[0] + queryWords[n + 1]].filter(
          (w) => all.has(w),
        );
      hits = joined ?? [];
    }
    if (!hits.length && q.typing && n === q.words.length - 1) {
      hits = list.filter((w) => w.startsWith(forms[0])).slice(0, 1);
      worth = 0.6;
    }
    if (!hits.length) {
      hits = list.filter((w) => misspelt(forms[0], w)).slice(0, 1);
      worth = 0.7;
    }
    if (!hits.length) {
      if (weight === 1) complete = false;
      return;
    }
    hits.forEach((w) => used.add(w));
    found += weight * worth;
    if (hits.some((w) => inHead.has(w))) foundInHead += weight * worth;
  });
  let score = found / total + 0.25 * (foundInHead / total);

  const extra = (w: string) =>
    !used.has(w) && !q.asked.has(w) && !NEUTRAL.has(w);
  const headExtra = [...inHead].filter(extra);
  const costInHead = (w: string) =>
    COOKING.has(w) ? 0.05 : CHANGES.has(w) || FOODS.has(w) ? 0.4 : 0.25;
  score -= Math.min(
    1,
    headExtra.reduce((s, w) => s + costInHead(w), 0),
  );
  // "Apple pie filling" is a filling
  if (headExtra.includes(head[head.length - 1])) score -= 0.25;

  const cost = (w: string) => {
    if (/^\d/.test(w)) return 0.02;
    if (COOKING.has(w)) return q.cooking.length ? 0.12 : 0.03;
    if (CHANGES.has(w)) return 0.25;
    return FOODS.has(w) ? 0.18 : 0.06;
  };
  score -= Math.min(
    0.7,
    [...new Set(rest)]
      .filter((w) => extra(w) && !inHead.has(w))
      .reduce((s, w) => s + cost(w), 0),
  );
  // "Chocolate milk" isn't "milk chocolate"
  const last = q.words[q.words.length - 1]?.forms ?? [];
  if (
    q.words.length > 1 &&
    used.has(head[head.length - 1]) &&
    !last.includes(head[head.length - 1]) &&
    last.some((w) => inHead.has(w))
  ) {
    score -= 0.25;
  }
  if (!complete) score -= 0.2;
  if (all.has('nf') || all.has('nfs') || all.has('average')) score += 0.08;
  if (q.cooked && all.has('raw')) score -= 0.35;
  if (brand) score -= 0.4;
  score -= shelf;
  return { score, complete, related: found > 0 };
}

/** How far a food's energy and macros are from what the AI read: 0 is equal. */
export function contentGap(a: Reading, b: Reading): number {
  return (
    Math.abs(Math.log((a.kcal + 20) / (b.kcal + 20))) +
    (Math.abs(a.protein - b.protein) +
      Math.abs(a.carbs - b.carbs) +
      Math.abs(a.fat - b.fat)) /
      40
  );
}

export function foodFit(q: FoodQuery, food: MatchFood, reading?: Reading): Fit {
  const fits = [nameFit(q, food.name)];
  // A brand counts when it's asked for and costs nothing when it isn't
  const own = wordsOf(food.brand ?? '').filter((w) => q.asked.has(w));
  if (own.length) fits.push(nameFit(q, `${own.join(' ')} ${food.name}`));
  for (const other of food.names ?? []) {
    const fit = nameFit(q, other);
    fits.push({ ...fit, score: fit.score - 0.03 });
  }
  const best = fits.reduce((a, b) => (b.score > a.score ? b : a));
  return {
    ...best,
    gap: reading && food.per100 ? contentGap(reading, food.per100) : 0,
  };
}
