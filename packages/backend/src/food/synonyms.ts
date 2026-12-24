/**
 * Words that mean the same food, so a search in one spelling or dialect
 * finds foods named in another: a UK "courgette" finds USDA's "zucchini",
 * and "yoghurt" finds "yogurt". Single words only, all as searchKey()
 * writes them (lowercase, no accents), and only pairs that are never
 * ambiguous (no "chips", "biscuit" or "jelly", which mean different foods
 * in the UK and the US).
 */
const GROUPS: readonly string[][] = [
  ['yoghurt', 'yogurt', 'yoghourt'],
  ['courgette', 'zucchini'],
  ['aubergine', 'eggplant', 'brinjal'],
  ['coriander', 'cilantro'],
  ['rocket', 'arugula'],
  ['prawn', 'shrimp'],
  ['porridge', 'oatmeal'],
  ['beetroot', 'beet'],
  ['swede', 'rutabaga'],
  ['chickpea', 'garbanzo'],
  ['cornflour', 'cornstarch'],
  ['coley', 'pollock', 'pollack'],
  ['mandarin', 'tangerine'],
  ['soy', 'soya'],
  ['chili', 'chilli', 'chile'],
  ['hummus', 'houmous', 'hommus'],
  ['doughnut', 'donut'],
  ['omelette', 'omelet'],
  ['lasagne', 'lasagna'],
  ['ketchup', 'catsup'],
  ['canned', 'tinned'],
  ['rapeseed', 'canola'],
  ['barbecue', 'bbq', 'barbecued'],
  ['sweetcorn', 'corn'],
  ['wholemeal', 'wholewheat'],
  ['pitta', 'pita'],
  ['chapati', 'chapatti'],
  ['poppadom', 'papad', 'papadum'],
  ['papaya', 'pawpaw'],
  ['groundnut', 'peanut'],
  ['minced', 'mince'],
  ['frankfurter', 'wiener'],
  ['macaroni', 'mac'],
  ['bhaji', 'bhajia', 'pakora'],
  ['borscht', 'borsch'],
  ['dal', 'dahl', 'dhal', 'daal'],
];

const BY_WORD = new Map<string, string[]>();
for (const group of GROUPS) {
  for (const word of group) {
    BY_WORD.set(
      word,
      group.filter((w) => w !== word),
    );
  }
}

/**
 * Whole names that differ between countries, tried as well as what was
 * typed. The country codes are where the first name means the second; none
 * means everywhere.
 */
const NAMES: readonly [RegExp, string, string[]?][] = [
  [/\bchips\b/, 'french fries', ['gb', 'ie', 'ng']],
  [/\bcrisps\b/, 'potato chips'],
  [/\bjacket potato/, 'baked potato'],
  [/\b(\w+) mince\b/, 'ground $1'],
  [/\bblack coffee\b/, 'brewed coffee'],
  [/\b(coca cola|coke|pepsi)\b/, 'cola'],
  [/\b(sparkling|fizzy|soda) water\b/, 'carbonated water'],
  [/\b(ice lolly|popsicle)\b/, 'ice pop'],
  [/\bwhole ?wheat\b/, 'wholemeal'],
  [/\bwholemeal\b/, 'whole wheat'],
  [/\bjello\b/, 'gelatin dessert'],
  [/\bicing sugar\b/, 'powdered sugar'],
  [/\bcaster sugar\b/, 'white sugar'],
  [/\bplain flour\b/, 'all purpose flour'],
  [/\bspring onion/, 'green onion'],
  [/\bscallion/, 'spring onion'],
  [/\bgherkin/, 'cucumber pickle'],
  [/\bbroad bean/, 'fava bean'],
  [/\bfava bean/, 'broad bean'],
  [/\bbutter bean/, 'lima bean'],
  [/\blima bean/, 'butter bean'],
  [/\bcandy ?floss\b/, 'cotton candy'],
  [/\bfairy cake/, 'cupcake'],
  [/\bdouble cream\b/, 'heavy cream'],
  [/\bheavy cream\b/, 'double cream'],
  [/\bsingle cream\b/, 'light cream'],
  [/\btreacle\b/, 'molasses'],
  [/\bfish finger/, 'fish stick'],
  [/\bfish stick/, 'fish finger'],
  [/\bsemi skimmed milk\b/, 'reduced fat milk'],
  [/\bicecream\b/, 'ice cream'],
  [/\bveggie\b/, 'vegetable'],
  [/\bveggie\b/, 'vegetarian'],
  [/\baloo gobi\b/, 'cauliflower and potato'],
  [/\bfilet mignon\b/, 'beef tenderloin steak'],
  [/\bmarmite\b/, 'yeast extract'],
  [/\bcollard greens\b/, 'collards'],
  [/\bgarden egg/, 'eggplant'],
  [/\bharicots verts\b/, 'french beans'],
  [/\bbone broth\b/, 'broth'],
];

/** Other names for what was typed (as searchKey() writes it), or none. */
export function otherNamesOf(key: string, country = ''): string[] {
  return NAMES.filter(([, , where]) => !where || where.includes(country))
    .filter(([from]) => from.test(key))
    .map(([from, to]) => key.replace(from, to));
}

/** The other words for the same food, or none. */
export function synonymsOf(word: string): string[] {
  return BY_WORD.get(word) ?? [];
}
