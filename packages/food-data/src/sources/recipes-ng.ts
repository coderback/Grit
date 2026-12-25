import type { Recipe, RecipeIngredient } from './recipes';
import { WATER } from './recipes';

/**
 * Nigerian dishes (Phase 8.3, the first region), as GRIT's own recipes.
 *
 * Ingredients are foods already in GRIT's database (USDA FoodData Central,
 * UK CoFID, Canada's CNF), so the values trace to measured data. Amounts
 * are a typical home pot. Yields (cooked weight ÷ ingredients' weight) are
 * estimates for the cooking method. Portion weights are GRIT's estimates of
 * common servings, to be checked against a Nigerian food photo atlas.
 *
 * Some ingredients aren't in the database. Where another food's published
 * calories and macros are close, it stands in for those only (`standIn`), and
 * the dish leaves out the vitamins and minerals it can't know:
 * - chickpeas for bambara beans (20 g protein, 6.5 g fat, 59 g carbs);
 * - macadamias for ogbono (9 g protein, 68 g fat, 19 g carbs);
 * - coconut milk for palm fruit extract (2 g protein, 24 g fat, 6 g carbs on
 *   a can's label);
 * - pig's feet for cow foot, the loosest match: studies give cow foot more
 *   protein (25 to 40 g, against 22), and its fat isn't known;
 * - taro leaves for afang, spinach for bitter leaf and oha.
 *
 * Known gaps, which make some values approximate:
 * - palm oil is USDA's refined palm oil, which has none of red palm oil's
 *   beta-carotene, so vitamin A in palm oil dishes is understated;
 * - dried crayfish and stockfish are fresh crayfish and cod scaled to dry
 *   weight (see `concentrate`);
 * - locust beans (iru, ogiri), uziza, utazi and ugba aren't in the database:
 *   left out where they're a seasoning. Isi ewu (goat head) and ponmo (cow
 *   skin) wait, with no figures to rely on;
 * - waterleaf is purslane, a close relative;
 * - egusi is USDA's dried watermelon seed kernels, a close relative.
 *
 * Local names: Yoruba (yo), Igbo (ig), Hausa (ha), Nigerian Pidgin (pcm)
 * and Nigerian English (en-NG). Search ignores accents and tone marks.
 */

// ── Ingredients (ids as in GRIT's database) ─────────────────────────────────

const RICE_PARBOILED = 'fdc_ndb-20046'; // long-grain, parboiled, dry
const RICE_WHITE = 'fdc_ndb-20044'; // long-grain, regular, dry
const TOMATO = 'fdc_ndb-11529';
const TOMATO_PASTE = 'fdc_ndb-11546';
const RED_PEPPER = 'fdc_fndds-75122200'; // tatashe
const SCOTCH_BONNET = 'fdc_ndb-11819'; // ata rodo: hot chili, red, raw
const ONION = 'fdc_ndb-11282';
const VEG_OIL = 'fdc_ndb-4669'; // soybean, the usual "vegetable oil"
const GROUNDNUT_OIL = 'fdc_ndb-4042';
const PALM_OIL = 'fdc_ndb-4055';
const BOUILLON = 'fdc_ndb-6080'; // seasoning cubes: chicken bouillon, dry
const SALT = 'fdc_ndb-2047';
const CURRY = 'fdc_ndb-2015';
const THYME = 'fdc_ndb-2042';
const GARLIC = 'fdc_ndb-11215';
const GINGER = 'fdc_ndb-11216';
const NUTMEG = 'fdc_ndb-2025';
const CAYENNE = 'fdc_ndb-2031';
const PAPRIKA = 'fdc_ndb-2028';
const GARLIC_POWDER = 'fdc_ndb-2020';
const BEEF = 'fdc_ndb-23093'; // chuck for stew, raw
const GOAT = 'fdc_ndb-17168';
const LIVER = 'fdc_ndb-13325';
const COD = 'fdc_ndb-15015'; // for stockfish
const CRAYFISH = 'fdc_ndb-15145'; // for dried crayfish
const EGUSI = 'fdc_ndb-12174'; // watermelon seed kernels, dried
const AMARANTH_BOILED = 'fdc_ndb-11004'; // tete, efo
const SPINACH_BOILED = 'fdc_ndb-11458';
const JUTE_BOILED = 'fdc_ndb-11232'; // ewedu, ayoyo
const OKRA = 'fdc_ndb-11278';
const MIXED_VEG = 'fdc_ndb-11322'; // peas and carrots, frozen
const COWPEAS = 'fdc_ndb-16062'; // black-eyed and brown beans, dry
const EGG = 'fdc_fndds-31101010';
const GARRI = 'cofid_11-899';
const YAM_FLOUR = 'cnf_6188'; // elubo
const YAM = 'fdc_ndb-11601';
const YAM_BOILED = 'fdc_ndb-11602';
const CASSAVA = 'fdc_ndb-11134';
const SEMOLINA = 'fdc_ndb-100269';
const CORN_FLOUR = 'fdc_ndb-20316'; // whole-grain, white
const MILLET = 'fdc_ndb-20031';
const PLANTAIN_RIPE = 'fdc_ndb-9277';
const PLANTAIN_FRIED = 'fdc_ndb-9447'; // ripe, fried
const FLOUR = 'fdc_ndb-20081'; // all-purpose, enriched
const SUGAR = 'fdc_ndb-19335';
const YEAST = 'fdc_ndb-18375';
const MARGARINE = 'fdc_ndb-4610';
const MILK_POWDER = 'fdc_ndb-1090';
const PEANUTS = 'fdc_ndb-16390'; // dry-roasted
const HIBISCUS = 'fdc_ndb-14649'; // brewed
const PINEAPPLE = 'fdc_ndb-9266';
const GREEN_PEPPER = 'fdc_ndb-11333';
const UGU = 'fdc_ndb-11418'; // fluted pumpkin: pumpkin leaves, raw
const WATERLEAF = 'fdc_ndb-11427'; // purslane, raw
const COCOYAM = 'fdc_ndb-11518'; // taro, raw
const PUMPKIN = 'fdc_ndb-11422';
const GARDEN_EGG = 'fdc_ndb-11209'; // eggplant, raw
const CARROT = 'fdc_ndb-11124';
const POTATO = 'fdc_ndb-11352';
const SWEETCORN = 'fdc_ndb-11167';
const COCONUT_MILK = 'fdc_ndb-12117';
const RICE_BROWN = 'fdc_ndb-20040'; // for ofada, which keeps some bran
const PASTA = 'fdc_ndb-20120';
const WHOLE_WHEAT = 'fdc_ndb-20649';
const OATS = 'fdc_fndds-57602100';
const STARCH = 'fdc_ndb-20068'; // cassava starch: tapioca, dry
const MILLET_FLOUR = 'fdc_ndb-20647';
const PEANUT_CAKE = 'fdc_ndb-16100'; // peanut flour, low fat: oil pressed out
const CATFISH = 'fdc_ndb-15010';
const MACKEREL = 'fdc_ndb-15046'; // titus
const CHICKEN = 'fdc_ndb-100373'; // thigh, meat and skin, raw
const CHICKEN_LEAN = 'fdc_ndb-100305'; // thigh, boneless, skinless, raw
const GIZZARD = 'fdc_ndb-5023';
const BEEF_LEAN = 'fdc_ndb-23651'; // round, lean, raw
const BEEF_MINCE = 'fdc_ndb-23572';
const EGG_BOILED = 'fdc_ndb-1129';
const YOGURT = 'fdc_ndb-1116';
// Stand-ins, for calories and macros only (see above)
const BAMBARA = 'fdc_ndb-16056';
const OGBONO = 'fdc_ndb-12131';
const PALM_FRUIT = 'fdc_ndb-12117';
const COW_FOOT = 'fdc_fndds-22707010'; // cooked
const AFANG = 'fdc_ndb-11520';

// Dried crayfish and stockfish: fresh is about 80% water, dried 10–15%
const DRIED = 4.5;
// Smoked dried catfish keeps more water, about 25%
const SMOKED = 3.5;

const i = (
  food: string,
  grams: number,
  label: string,
  concentrate?: number,
): RecipeIngredient => ({
  food,
  grams,
  label,
  ...(concentrate ? { concentrate } : {}),
});
const standIn = (
  food: string,
  grams: number,
  label: string,
  standIn: string,
): RecipeIngredient => ({ food, grams, label, standIn });
const water = (grams: number) => i(WATER, grams, 'water');

// Common portions
const PLATE = { label: '1 plate', grams: 300, typical: true };
const COOKING_SPOON = { label: '1 cooking spoon', grams: 60 };
const PARTY_PACK = { label: '1 takeaway pack', grams: 450 };
const SOUP_PORTION = {
  label: '1 portion (with swallow)',
  grams: 200,
  typical: true,
};
const SWALLOW = [
  { label: '1 small wrap', grams: 150 },
  { label: '1 wrap', grams: 250, typical: true },
  { label: '1 big wrap', grams: 400 },
];

const NG = ['ng'];

export const RECIPES_NG: Recipe[] = [
  // ── Rice ──────────────────────────────────────────────────────────────────
  {
    id: 'ng-jollof-rice',
    name: 'Jollof rice',
    names: [
      { name: 'Jollof', lang: 'en-NG' },
      { name: 'Party jollof', lang: 'en-NG' },
    ],
    category: 'Rice dishes',
    countries: NG,
    ingredients: [
      i(RICE_PARBOILED, 500, 'parboiled rice'),
      i(TOMATO, 300, 'tomatoes'),
      i(RED_PEPPER, 200, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(ONION, 150, 'onion'),
      i(TOMATO_PASTE, 70, 'tomato paste'),
      i(VEG_OIL, 100, 'vegetable oil'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      i(CURRY, 3, 'curry powder'),
      i(THYME, 2, 'dried thyme'),
      water(700),
    ],
    yield: 0.85,
    cooked: true,
    servings: [PLATE, COOKING_SPOON, PARTY_PACK],
  },
  {
    id: 'ng-fried-rice',
    name: 'Nigerian fried rice',
    names: [{ name: 'Fried rice', lang: 'en-NG' }],
    category: 'Rice dishes',
    countries: NG,
    ingredients: [
      i(RICE_PARBOILED, 500, 'parboiled rice'),
      i(MIXED_VEG, 300, 'peas, carrots and green beans'),
      i(LIVER, 100, 'beef liver'),
      i(ONION, 100, 'onion'),
      i(VEG_OIL, 80, 'vegetable oil'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      i(CURRY, 5, 'curry powder'),
      i(THYME, 2, 'dried thyme'),
      water(650),
    ],
    yield: 0.85,
    cooked: true,
    servings: [PLATE, COOKING_SPOON, PARTY_PACK],
  },
  {
    id: 'ng-coconut-rice',
    name: 'Nigerian coconut rice',
    names: [{ name: 'Coconut rice', lang: 'en-NG' }],
    category: 'Rice dishes',
    countries: NG,
    ingredients: [
      i(RICE_PARBOILED, 500, 'parboiled rice'),
      i(COCONUT_MILK, 400, 'coconut milk'),
      i(ONION, 80, 'onion'),
      i(SCOTCH_BONNET, 10, 'scotch bonnet (ata rodo)'),
      i(CRAYFISH, 10, 'ground dried crayfish', DRIED),
      i(VEG_OIL, 20, 'vegetable oil'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(700),
    ],
    yield: 0.85,
    cooked: true,
    servings: [PLATE, COOKING_SPOON, PARTY_PACK],
  },
  {
    id: 'ng-ofada-rice',
    name: 'Ofada rice',
    names: [
      { name: 'Ìrẹsì ọ̀fadà', lang: 'yo' },
      { name: 'Local rice', lang: 'en-NG' },
    ],
    category: 'Rice dishes',
    countries: NG,
    ingredients: [i(RICE_BROWN, 100, 'ofada rice (partly milled)'), water(200)],
    yield: 0.93,
    cooked: true,
    servings: [PLATE, COOKING_SPOON],
  },
  {
    id: 'ng-rice-and-beans',
    name: 'Rice and beans',
    names: [
      { name: 'Shinkafa da wake', lang: 'ha' },
      { name: 'Waakye', lang: 'en-NG' },
      { name: 'Ìrẹsì àti ẹ̀wà', lang: 'yo' },
    ],
    category: 'Rice dishes',
    countries: NG,
    ingredients: [
      i(RICE_PARBOILED, 300, 'parboiled rice'),
      i(COWPEAS, 200, 'beans'),
      i(SALT, 5, 'salt'),
      water(1200),
    ],
    yield: 0.78,
    cooked: true,
    servings: [PLATE, COOKING_SPOON],
  },
  {
    id: 'ng-palm-oil-rice',
    name: 'Palm oil rice',
    names: [
      { name: 'Native jollof rice', lang: 'en-NG' },
      { name: 'Native rice', lang: 'en-NG' },
      { name: 'Concoction rice', lang: 'en-NG' },
    ],
    category: 'Rice dishes',
    countries: NG,
    ingredients: [
      i(RICE_PARBOILED, 500, 'parboiled rice'),
      i(PALM_OIL, 110, 'palm oil'),
      i(RED_PEPPER, 200, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(ONION, 120, 'onion'),
      i(CATFISH, 60, 'smoked dried catfish', SMOKED),
      i(CRAYFISH, 30, 'ground dried crayfish', DRIED),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(800),
    ],
    yield: 0.85,
    cooked: true,
    servings: [PLATE, COOKING_SPOON, PARTY_PACK],
  },
  {
    id: 'ng-jollof-spaghetti',
    name: 'Jollof spaghetti',
    names: [
      { name: 'Spaghetti jollof', lang: 'en-NG' },
      { name: 'Jollof pasta', lang: 'en-NG' },
    ],
    category: 'Rice dishes',
    countries: NG,
    ingredients: [
      i(PASTA, 500, 'spaghetti'),
      i(TOMATO, 300, 'tomatoes'),
      i(RED_PEPPER, 200, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(TOMATO_PASTE, 70, 'tomato paste'),
      i(ONION, 100, 'onion'),
      i(VEG_OIL, 90, 'vegetable oil'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      i(CURRY, 3, 'curry powder'),
      i(THYME, 2, 'dried thyme'),
      water(750),
    ],
    yield: 0.85,
    cooked: true,
    servings: [PLATE, COOKING_SPOON, PARTY_PACK],
  },
  {
    id: 'ng-rice-and-stew',
    name: 'Rice and stew',
    names: [
      { name: 'White rice and stew', lang: 'en-NG' },
      { name: 'Rice and red stew', lang: 'en-NG' },
    ],
    category: 'Rice dishes',
    countries: NG,
    ingredients: [
      i(RICE_PARBOILED, 350, 'parboiled rice'),
      i(TOMATO, 280, 'tomatoes'),
      i(RED_PEPPER, 140, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 12, 'scotch bonnet (ata rodo)'),
      i(ONION, 70, 'onion'),
      i(VEG_OIL, 70, 'vegetable oil'),
      i(BEEF, 250, 'beef'),
      i(BOUILLON, 6, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(700),
    ],
    yield: 0.78,
    cooked: true,
    servings: [
      { label: '1 plate', grams: 400, typical: true },
      { label: '1 takeaway pack', grams: 500 },
    ],
  },

  // ── Stews and soups ───────────────────────────────────────────────────────
  {
    id: 'ng-tomato-stew',
    name: 'Nigerian tomato stew',
    names: [
      { name: 'Ọbẹ̀ ata', lang: 'yo' },
      { name: 'Red stew', lang: 'en-NG' },
      { name: 'Stew', lang: 'pcm' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(TOMATO, 800, 'tomatoes'),
      i(RED_PEPPER, 400, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 40, 'scotch bonnet (ata rodo)'),
      i(ONION, 200, 'onion'),
      i(VEG_OIL, 200, 'vegetable oil'),
      i(BOUILLON, 15, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      i(CURRY, 3, 'curry powder'),
      i(THYME, 2, 'dried thyme'),
    ],
    // Fried down until the oil rises
    yield: 0.6,
    cooked: true,
    servings: [
      { label: '1 cooking spoon', grams: 60, typical: true },
      { label: '1 bowl', grams: 150 },
    ],
  },
  {
    id: 'ng-egusi-soup',
    name: 'Egusi soup',
    names: [
      { name: 'Ọbẹ̀ ẹ̀gúsí', lang: 'yo' },
      { name: 'Ofe egusi', lang: 'ig' },
      { name: 'Miyan agushi', lang: 'ha' },
      { name: 'Melon seed soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(EGUSI, 300, 'ground egusi (melon seeds)'),
      i(PALM_OIL, 150, 'palm oil'),
      i(BEEF, 500, 'beef'),
      i(COD, 50, 'stockfish', DRIED),
      i(CRAYFISH, 30, 'ground dried crayfish', DRIED),
      i(SPINACH_BOILED, 300, 'leafy greens (ugu or spinach)'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 30, 'scotch bonnet (ata rodo)'),
      i(BOUILLON, 15, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(600),
    ],
    yield: 0.8,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-efo-riro',
    name: 'Efo riro',
    names: [
      { name: 'Ẹ̀fọ́ rírò', lang: 'yo' },
      { name: 'Vegetable soup (efo)', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(AMARANTH_BOILED, 600, 'amaranth leaves (tete)'),
      i(PALM_OIL, 120, 'palm oil'),
      i(RED_PEPPER, 200, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 30, 'scotch bonnet (ata rodo)'),
      i(ONION, 100, 'onion'),
      i(BEEF, 300, 'beef'),
      i(COD, 40, 'stockfish', DRIED),
      i(CRAYFISH, 20, 'ground dried crayfish', DRIED),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
    ],
    yield: 0.85,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-ewedu',
    name: 'Ewedu soup',
    names: [
      { name: 'Ewédú', lang: 'yo' },
      { name: 'Ayoyo', lang: 'ha' },
      { name: 'Jute leaf soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(JUTE_BOILED, 400, 'jute leaves (ewedu)'),
      i(CRAYFISH, 10, 'ground dried crayfish', DRIED),
      i(BOUILLON, 5, 'seasoning cubes'),
      i(SALT, 3, 'salt'),
      water(200),
    ],
    yield: 0.9,
    cooked: true,
    servings: [
      { label: '1 portion (with swallow)', grams: 150, typical: true },
      COOKING_SPOON,
    ],
  },
  {
    id: 'ng-okra-soup',
    name: 'Okra soup',
    names: [
      { name: 'Ọbẹ̀ ilá', lang: 'yo' },
      { name: 'Ofe okwuru', lang: 'ig' },
      { name: 'Miyan kubewa', lang: 'ha' },
      { name: 'Okro soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(OKRA, 500, 'okra'),
      i(PALM_OIL, 100, 'palm oil'),
      i(BEEF, 300, 'beef'),
      i(COD, 40, 'stockfish', DRIED),
      i(CRAYFISH, 20, 'ground dried crayfish', DRIED),
      i(SPINACH_BOILED, 150, 'leafy greens (ugu or spinach)'),
      i(ONION, 80, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(500),
    ],
    yield: 0.8,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-goat-pepper-soup',
    name: 'Goat meat pepper soup',
    names: [
      { name: 'Pepper soup', lang: 'en-NG' },
      { name: 'Pepper soup', lang: 'pcm' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(GOAT, 800, 'goat meat'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 30, 'scotch bonnet (ata rodo)'),
      i(GINGER, 10, 'ginger'),
      i(GARLIC, 10, 'garlic'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(1200),
    ],
    yield: 0.85,
    cooked: true,
    servings: [
      { label: '1 bowl', grams: 400, typical: true },
      { label: '1 cup', grams: 250 },
    ],
  },
  {
    id: 'ng-banga-soup',
    name: 'Banga soup',
    names: [
      { name: 'Ofe akwu', lang: 'ig' },
      { name: 'Palm nut soup', lang: 'en-NG' },
      { name: 'Palm fruit soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      standIn(PALM_FRUIT, 800, 'palm fruit extract', 'coconut milk'),
      i(CATFISH, 500, 'fresh catfish'),
      i(BEEF, 300, 'beef'),
      i(CRAYFISH, 30, 'ground dried crayfish', DRIED),
      i(ONION, 80, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(400),
    ],
    yield: 0.75,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-afang-soup',
    name: 'Afang soup',
    names: [
      { name: 'Ofe okazi', lang: 'ig' },
      { name: 'Okazi soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      standIn(AFANG, 300, 'afang (okazi) leaves', 'taro leaves'),
      i(WATERLEAF, 600, 'waterleaf'),
      i(BEEF, 500, 'beef'),
      i(COD, 50, 'stockfish', DRIED),
      i(CATFISH, 60, 'smoked dried catfish', SMOKED),
      i(CRAYFISH, 40, 'ground dried crayfish', DRIED),
      i(PALM_OIL, 160, 'palm oil'),
      i(ONION, 50, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(200),
    ],
    yield: 0.75,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-edikang-ikong',
    name: 'Edikang ikong',
    names: [
      { name: 'Edikaikong', lang: 'en-NG' },
      { name: 'Edikang ikong soup', lang: 'en-NG' },
      { name: 'Ugu and waterleaf soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(UGU, 600, 'ugu (fluted pumpkin leaves)'),
      i(WATERLEAF, 600, 'waterleaf'),
      i(BEEF, 500, 'beef'),
      i(COD, 50, 'stockfish', DRIED),
      i(CATFISH, 60, 'smoked dried catfish', SMOKED),
      i(CRAYFISH, 40, 'ground dried crayfish', DRIED),
      i(PALM_OIL, 200, 'palm oil'),
      i(ONION, 80, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
    ],
    // No water is added: the leaves give up their own
    yield: 0.75,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-oha-soup',
    name: 'Oha soup',
    names: [
      { name: 'Ofe ọha', lang: 'ig' },
      { name: 'Ora soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(COCOYAM, 250, 'cocoyam'),
      standIn(SPINACH_BOILED, 120, 'oha leaves', 'spinach'),
      i(PALM_OIL, 110, 'palm oil'),
      i(BEEF, 500, 'beef'),
      i(COD, 50, 'stockfish', DRIED),
      i(CATFISH, 50, 'smoked dried catfish', SMOKED),
      i(CRAYFISH, 30, 'ground dried crayfish', DRIED),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(BOUILLON, 15, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(900),
    ],
    yield: 0.8,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-bitterleaf-soup',
    name: 'Bitterleaf soup',
    names: [
      { name: 'Ofe onugbu', lang: 'ig' },
      { name: 'Bitter leaf soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(COCOYAM, 250, 'cocoyam'),
      standIn(SPINACH_BOILED, 110, 'washed bitter leaf', 'spinach'),
      i(PALM_OIL, 130, 'palm oil'),
      i(BEEF, 500, 'beef'),
      i(COD, 50, 'stockfish', DRIED),
      i(CATFISH, 50, 'smoked dried catfish', SMOKED),
      i(CRAYFISH, 30, 'ground dried crayfish', DRIED),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(BOUILLON, 15, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(900),
    ],
    yield: 0.8,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-nsala-soup',
    name: 'Nsala soup',
    names: [
      { name: 'Ofe nsala', lang: 'ig' },
      { name: 'White soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(CATFISH, 900, 'fresh catfish'),
      i(YAM, 200, 'yam (to thicken)'),
      i(CRAYFISH, 20, 'ground dried crayfish', DRIED),
      i(ONION, 50, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(BOUILLON, 15, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(1100),
    ],
    yield: 0.85,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-ogbono-soup',
    name: 'Ogbono soup',
    names: [
      { name: 'Ofe ọgbọnọ', lang: 'ig' },
      { name: 'Ọbẹ̀ apọ̀n', lang: 'yo' },
      { name: 'Draw soup', lang: 'pcm' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      standIn(OGBONO, 120, 'ground ogbono', 'macadamias'),
      i(PALM_OIL, 90, 'palm oil'),
      i(BEEF, 500, 'beef'),
      i(COD, 50, 'stockfish', DRIED),
      i(CATFISH, 40, 'smoked dried catfish', SMOKED),
      i(CRAYFISH, 30, 'ground dried crayfish', DRIED),
      i(SPINACH_BOILED, 150, 'leafy greens (ugu or spinach)'),
      i(ONION, 50, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(1100),
    ],
    yield: 0.85,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-gbegiri',
    name: 'Gbegiri',
    names: [
      { name: 'Gbẹ̀gìrì', lang: 'yo' },
      { name: 'Bean soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(COWPEAS, 300, 'peeled beans'),
      i(PALM_OIL, 60, 'palm oil'),
      i(ONION, 60, 'onion'),
      i(SCOTCH_BONNET, 15, 'scotch bonnet (ata rodo)'),
      i(CRAYFISH, 10, 'ground dried crayfish', DRIED),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(1300),
    ],
    yield: 0.75,
    cooked: true,
    servings: [
      { label: '1 portion (with swallow)', grams: 150, typical: true },
      COOKING_SPOON,
    ],
  },
  {
    id: 'ng-groundnut-soup',
    name: 'Nigerian groundnut soup',
    names: [
      { name: 'Miyan gyada', lang: 'ha' },
      { name: 'Groundnut soup', lang: 'en-NG' },
      { name: 'Omisagwe', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(PEANUTS, 250, 'ground groundnuts'),
      i(BEEF, 500, 'beef'),
      i(TOMATO, 200, 'tomatoes'),
      i(RED_PEPPER, 100, 'red bell pepper (tatashe)'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(VEG_OIL, 40, 'vegetable oil'),
      i(SPINACH_BOILED, 150, 'leafy greens'),
      i(CRAYFISH, 20, 'ground dried crayfish', DRIED),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(1000),
    ],
    yield: 0.8,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-miyan-taushe',
    name: 'Miyan taushe',
    names: [
      { name: 'Miyan taushe', lang: 'ha' },
      { name: 'Pumpkin soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(PUMPKIN, 800, 'pumpkin'),
      i(PEANUTS, 100, 'ground groundnuts'),
      i(BEEF, 400, 'beef'),
      i(TOMATO, 200, 'tomatoes'),
      i(RED_PEPPER, 150, 'red bell pepper (tatashe)'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(SPINACH_BOILED, 200, 'leafy greens (alayyahu)'),
      i(PALM_OIL, 80, 'palm oil'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(500),
    ],
    yield: 0.8,
    cooked: true,
    servings: [SOUP_PORTION, COOKING_SPOON, { label: '1 bowl', grams: 300 }],
  },
  {
    id: 'ng-catfish-pepper-soup',
    name: 'Catfish pepper soup',
    names: [
      { name: 'Point and kill', lang: 'pcm' },
      { name: 'Fish pepper soup', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(CATFISH, 1000, 'fresh catfish'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 30, 'scotch bonnet (ata rodo)'),
      i(GINGER, 10, 'ginger'),
      i(GARLIC, 10, 'garlic'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(1200),
    ],
    yield: 0.88,
    cooked: true,
    servings: [
      { label: '1 bowl', grams: 400, typical: true },
      { label: '1 cup', grams: 250 },
    ],
  },
  {
    id: 'ng-chicken-pepper-soup',
    name: 'Chicken pepper soup',
    names: [{ name: 'Chicken peppersoup', lang: 'en-NG' }],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(CHICKEN, 900, 'chicken'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 30, 'scotch bonnet (ata rodo)'),
      i(GINGER, 10, 'ginger'),
      i(GARLIC, 10, 'garlic'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(1200),
    ],
    yield: 0.85,
    cooked: true,
    servings: [
      { label: '1 bowl', grams: 400, typical: true },
      { label: '1 cup', grams: 250 },
    ],
  },
  {
    id: 'ng-yam-pepper-soup',
    name: 'Yam pepper soup',
    names: [{ name: 'Ukodo', lang: 'en-NG' }],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(YAM, 800, 'yam'),
      i(GOAT, 500, 'goat meat'),
      i(ONION, 80, 'onion'),
      i(SCOTCH_BONNET, 25, 'scotch bonnet (ata rodo)'),
      i(GINGER, 10, 'ginger'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(1200),
    ],
    yield: 0.85,
    cooked: true,
    servings: [
      { label: '1 bowl', grams: 400, typical: true },
      { label: '1 cup', grams: 250 },
    ],
  },
  {
    id: 'ng-ayamase',
    name: 'Ayamase',
    names: [
      { name: 'Ọbẹ̀ ọ̀fadà', lang: 'yo' },
      { name: 'Ofada stew', lang: 'en-NG' },
      { name: 'Ofada sauce', lang: 'en-NG' },
      { name: 'Designer stew', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(GREEN_PEPPER, 900, 'green bell pepper'),
      i(SCOTCH_BONNET, 40, 'scotch bonnet (ata rodo)'),
      i(ONION, 300, 'onion'),
      i(PALM_OIL, 220, 'palm oil'),
      i(BEEF, 500, 'assorted meat'),
      i(EGG_BOILED, 300, 'boiled eggs'),
      i(CRAYFISH, 15, 'ground dried crayfish', DRIED),
      i(BOUILLON, 15, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
    ],
    // Fried down until the oil rises
    yield: 0.65,
    cooked: true,
    servings: [
      { label: '1 cooking spoon', grams: 60, typical: true },
      { label: '1 bowl', grams: 150 },
    ],
  },
  {
    id: 'ng-chicken-stew',
    name: 'Nigerian chicken stew',
    names: [
      { name: 'Chicken stew', lang: 'en-NG' },
      { name: 'Ọbẹ̀ adìyẹ', lang: 'yo' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(TOMATO, 800, 'tomatoes'),
      i(RED_PEPPER, 400, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 30, 'scotch bonnet (ata rodo)'),
      i(ONION, 200, 'onion'),
      i(VEG_OIL, 140, 'vegetable oil'),
      i(CHICKEN, 1000, 'chicken'),
      i(BOUILLON, 15, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      i(CURRY, 3, 'curry powder'),
      i(THYME, 2, 'dried thyme'),
    ],
    // Fried down until the oil rises
    yield: 0.7,
    cooked: true,
    servings: [
      { label: '1 portion', grams: 150, typical: true },
      { label: '1 cooking spoon', grams: 60 },
    ],
  },
  {
    id: 'ng-beef-stew',
    name: 'Nigerian beef stew',
    names: [
      { name: 'Beef stew', lang: 'en-NG' },
      { name: 'Meat stew', lang: 'pcm' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(TOMATO, 800, 'tomatoes'),
      i(RED_PEPPER, 400, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 30, 'scotch bonnet (ata rodo)'),
      i(ONION, 200, 'onion'),
      i(VEG_OIL, 150, 'vegetable oil'),
      i(BEEF, 900, 'beef'),
      i(BOUILLON, 15, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      i(CURRY, 3, 'curry powder'),
      i(THYME, 2, 'dried thyme'),
    ],
    // Fried down until the oil rises
    yield: 0.68,
    cooked: true,
    servings: [
      { label: '1 portion', grams: 150, typical: true },
      { label: '1 cooking spoon', grams: 60 },
    ],
  },
  {
    id: 'ng-fish-stew',
    name: 'Nigerian fish stew',
    names: [
      { name: 'Fish stew', lang: 'en-NG' },
      { name: 'Ọbẹ̀ ẹja', lang: 'yo' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(TOMATO, 800, 'tomatoes'),
      i(RED_PEPPER, 400, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 30, 'scotch bonnet (ata rodo)'),
      i(ONION, 200, 'onion'),
      i(VEG_OIL, 130, 'vegetable oil'),
      i(MACKEREL, 900, 'mackerel (titus)'),
      i(BOUILLON, 15, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      i(CURRY, 3, 'curry powder'),
      i(THYME, 2, 'dried thyme'),
    ],
    // Fried down until the oil rises
    yield: 0.7,
    cooked: true,
    servings: [
      { label: '1 portion', grams: 150, typical: true },
      { label: '1 cooking spoon', grams: 60 },
    ],
  },
  {
    id: 'ng-egg-sauce',
    name: 'Nigerian egg sauce',
    names: [
      { name: 'Egg sauce', lang: 'en-NG' },
      { name: 'Egg stew', lang: 'en-NG' },
      { name: 'Fried egg sauce', lang: 'en-NG' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(EGG, 300, 'eggs'),
      i(TOMATO, 250, 'tomatoes'),
      i(RED_PEPPER, 100, 'red bell pepper (tatashe)'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 10, 'scotch bonnet (ata rodo)'),
      i(VEG_OIL, 60, 'vegetable oil'),
      i(BOUILLON, 5, 'seasoning cubes'),
      i(SALT, 3, 'salt'),
    ],
    yield: 0.85,
    cooked: true,
    servings: [
      { label: '1 portion', grams: 150, typical: true },
      { label: '1 cooking spoon', grams: 60 },
    ],
  },
  {
    id: 'ng-garden-egg-sauce',
    name: 'Garden egg sauce',
    names: [
      { name: 'Garden egg stew', lang: 'en-NG' },
      { name: 'Ọbẹ̀ ìgbá', lang: 'yo' },
    ],
    category: 'Soups and stews',
    countries: NG,
    ingredients: [
      i(GARDEN_EGG, 800, 'garden eggs'),
      i(PALM_OIL, 100, 'palm oil'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(RED_PEPPER, 100, 'red bell pepper (tatashe)'),
      i(CATFISH, 60, 'smoked dried catfish', SMOKED),
      i(CRAYFISH, 20, 'ground dried crayfish', DRIED),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(150),
    ],
    yield: 0.75,
    cooked: true,
    servings: [
      { label: '1 portion', grams: 150, typical: true },
      { label: '1 cooking spoon', grams: 60 },
    ],
  },

  // ── Swallows ──────────────────────────────────────────────────────────────
  {
    id: 'ng-eba',
    name: 'Eba',
    names: [
      { name: 'Ẹ̀bà', lang: 'yo' },
      { name: 'Garri (swallow)', lang: 'en-NG' },
    ],
    category: 'Swallows',
    countries: NG,
    ingredients: [i(GARRI, 100, 'garri'), water(160)],
    yield: 1,
    cooked: false,
    servings: SWALLOW,
  },
  {
    id: 'ng-amala',
    name: 'Amala',
    names: [
      { name: 'Àmàlà', lang: 'yo' },
      { name: 'Yam flour swallow', lang: 'en-NG' },
    ],
    category: 'Swallows',
    countries: NG,
    ingredients: [i(YAM_FLOUR, 100, 'yam flour (elubo)'), water(250)],
    yield: 0.95,
    cooked: true,
    servings: SWALLOW,
  },
  {
    id: 'ng-pounded-yam',
    name: 'Pounded yam',
    names: [
      { name: 'Iyán', lang: 'yo' },
      { name: 'Sakwara', lang: 'ha' },
    ],
    category: 'Swallows',
    countries: NG,
    ingredients: [i(YAM_BOILED, 100, 'boiled yam')],
    yield: 1,
    // Made from a food that's already cooked: its measured vitamins stand
    cooked: false,
    servings: SWALLOW,
  },
  {
    id: 'ng-fufu',
    name: 'Fufu',
    names: [
      { name: 'Akpụ', lang: 'ig' },
      { name: 'Fùfú', lang: 'yo' },
      { name: 'Cassava fufu', lang: 'en-NG' },
    ],
    category: 'Swallows',
    countries: NG,
    // Fermented cassava, boiled and pounded
    ingredients: [i(CASSAVA, 100, 'cassava')],
    yield: 1,
    cooked: true,
    servings: SWALLOW,
  },
  {
    id: 'ng-semo',
    name: 'Semo',
    names: [
      { name: 'Semovita', lang: 'en-NG' },
      { name: 'Semolina swallow', lang: 'en-NG' },
    ],
    category: 'Swallows',
    countries: NG,
    ingredients: [i(SEMOLINA, 100, 'semolina'), water(250)],
    yield: 0.95,
    cooked: true,
    servings: SWALLOW,
  },
  {
    id: 'ng-tuwo-shinkafa',
    name: 'Tuwo shinkafa',
    names: [
      { name: 'Tuwon shinkafa', lang: 'ha' },
      { name: 'Rice swallow', lang: 'en-NG' },
    ],
    category: 'Swallows',
    countries: NG,
    ingredients: [i(RICE_WHITE, 100, 'soft white rice'), water(220)],
    yield: 0.95,
    cooked: true,
    servings: SWALLOW,
  },
  {
    id: 'ng-tuwo-masara',
    name: 'Tuwo masara',
    names: [
      { name: 'Tuwon masara', lang: 'ha' },
      { name: 'Corn swallow', lang: 'en-NG' },
    ],
    category: 'Swallows',
    countries: NG,
    ingredients: [i(CORN_FLOUR, 100, 'white corn flour'), water(300)],
    yield: 0.95,
    cooked: true,
    servings: SWALLOW,
  },
  {
    id: 'ng-wheat-swallow',
    name: 'Wheat swallow',
    names: [
      { name: 'Tuwon alkama', lang: 'ha' },
      { name: 'Wheat meal', lang: 'en-NG' },
    ],
    category: 'Swallows',
    countries: NG,
    ingredients: [i(WHOLE_WHEAT, 100, 'whole wheat flour'), water(230)],
    yield: 0.95,
    cooked: true,
    servings: SWALLOW,
  },
  {
    id: 'ng-starch',
    name: 'Starch',
    names: [
      { name: 'Usi', lang: 'en-NG' },
      { name: 'Starch swallow', lang: 'en-NG' },
    ],
    category: 'Swallows',
    countries: NG,
    ingredients: [
      i(STARCH, 100, 'cassava starch'),
      i(PALM_OIL, 5, 'palm oil'),
      water(250),
    ],
    yield: 0.95,
    cooked: true,
    servings: SWALLOW,
  },
  {
    id: 'ng-oat-swallow',
    name: 'Oat swallow',
    names: [
      { name: 'Oatmeal swallow', lang: 'en-NG' },
      { name: 'Oat fufu', lang: 'en-NG' },
    ],
    category: 'Swallows',
    countries: NG,
    ingredients: [i(OATS, 100, 'ground oats'), water(250)],
    yield: 0.95,
    cooked: true,
    servings: SWALLOW,
  },

  // ── Beans ─────────────────────────────────────────────────────────────────
  {
    id: 'ng-moi-moi',
    name: 'Moi moi',
    names: [
      { name: 'Ọ̀lẹ̀lẹ̀', lang: 'yo' },
      { name: 'Moin moin', lang: 'en-NG' },
      { name: 'Moimoi', lang: 'en-NG' },
      { name: 'Bean pudding', lang: 'en-NG' },
    ],
    category: 'Beans',
    countries: NG,
    ingredients: [
      i(COWPEAS, 500, 'peeled beans'),
      i(RED_PEPPER, 150, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(ONION, 100, 'onion'),
      i(VEG_OIL, 80, 'vegetable oil'),
      i(CRAYFISH, 20, 'ground dried crayfish', DRIED),
      i(EGG, 100, 'eggs'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      water(600),
    ],
    // Steamed in leaves or tins: little is lost
    yield: 0.95,
    cooked: true,
    servings: [
      { label: '1 wrap (leaf)', grams: 150, typical: true },
      { label: '1 tin', grams: 120 },
    ],
  },
  {
    id: 'ng-akara',
    name: 'Akara',
    names: [
      { name: 'Àkàrà', lang: 'yo' },
      { name: 'Kosai', lang: 'ha' },
      { name: 'Bean fritters', lang: 'en-NG' },
    ],
    category: 'Beans',
    countries: NG,
    ingredients: [
      i(COWPEAS, 500, 'peeled beans'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(SALT, 5, 'salt'),
      water(150),
      // The oil the fritters take up when deep-fried
      i(VEG_OIL, 90, 'vegetable oil (absorbed in frying)'),
    ],
    yield: 0.82,
    cooked: true,
    servings: [{ label: '1 ball', grams: 25, typical: true }],
  },
  {
    id: 'ng-beans-porridge',
    name: 'Beans porridge',
    names: [
      { name: 'Ẹ̀wà', lang: 'yo' },
      { name: 'Agwa', lang: 'ig' },
      { name: 'Wake', lang: 'ha' },
      { name: 'Beans', lang: 'pcm' },
    ],
    category: 'Beans',
    countries: NG,
    ingredients: [
      i(COWPEAS, 500, 'beans'),
      i(PALM_OIL, 100, 'palm oil'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(CRAYFISH, 15, 'ground dried crayfish', DRIED),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(1500),
    ],
    yield: 0.75,
    cooked: true,
    servings: [PLATE, COOKING_SPOON],
  },
  {
    id: 'ng-ewa-agoyin',
    name: 'Ewa agoyin',
    names: [
      { name: 'Ẹ̀wà àgànyìn', lang: 'yo' },
      { name: 'Ewa aganyin', lang: 'en-NG' },
      { name: 'Mashed beans and pepper sauce', lang: 'en-NG' },
    ],
    category: 'Beans',
    countries: NG,
    ingredients: [
      i(COWPEAS, 500, 'beans'),
      i(PALM_OIL, 150, 'palm oil'),
      i(ONION, 200, 'onion'),
      i(CAYENNE, 15, 'ground dried chili'),
      i(CRAYFISH, 10, 'ground dried crayfish', DRIED),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(1700),
    ],
    yield: 0.7,
    cooked: true,
    servings: [PLATE, COOKING_SPOON],
  },
  {
    id: 'ng-okpa',
    name: 'Okpa',
    names: [
      { name: 'Ọkpa', lang: 'ig' },
      { name: 'Bambara nut pudding', lang: 'en-NG' },
      { name: 'Okpa di oku', lang: 'en-NG' },
    ],
    category: 'Beans',
    countries: NG,
    ingredients: [
      standIn(BAMBARA, 500, 'bambara bean flour', 'chickpeas'),
      i(PALM_OIL, 100, 'palm oil'),
      i(SCOTCH_BONNET, 15, 'scotch bonnet (ata rodo)'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(1200),
    ],
    // Steamed in leaves or bags: little is lost
    yield: 0.97,
    cooked: true,
    servings: [
      { label: '1 wrap', grams: 250, typical: true },
      { label: '1 small wrap', grams: 150 },
    ],
  },
  {
    id: 'ng-adalu',
    name: 'Adalu',
    names: [
      { name: 'Àdàlú', lang: 'yo' },
      { name: 'Beans and corn', lang: 'en-NG' },
    ],
    category: 'Beans',
    countries: NG,
    ingredients: [
      i(COWPEAS, 400, 'beans'),
      i(SWEETCORN, 400, 'sweetcorn'),
      i(PALM_OIL, 100, 'palm oil'),
      i(ONION, 100, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(CRAYFISH, 15, 'ground dried crayfish', DRIED),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(1300),
    ],
    yield: 0.72,
    cooked: true,
    servings: [PLATE, COOKING_SPOON],
  },
  {
    id: 'ng-beans-and-plantain',
    name: 'Beans and plantain',
    names: [
      { name: 'Beans and dodo', lang: 'en-NG' },
      { name: 'Fried plantain and beans', lang: 'en-NG' },
    ],
    category: 'Beans',
    countries: NG,
    ingredients: [
      i(COWPEAS, 300, 'beans'),
      i(PALM_OIL, 60, 'palm oil'),
      i(ONION, 60, 'onion'),
      i(SCOTCH_BONNET, 12, 'scotch bonnet (ata rodo)'),
      i(CRAYFISH, 9, 'ground dried crayfish', DRIED),
      i(BOUILLON, 6, 'seasoning cubes'),
      i(SALT, 4, 'salt'),
      water(600),
      i(PLANTAIN_FRIED, 500, 'ripe plantain, fried'),
    ],
    // The beans are boiled soft; the plantain is weighed fried
    yield: 0.92,
    cooked: true,
    servings: [{ label: '1 plate', grams: 350, typical: true }],
  },

  // ── Yam and plantain ──────────────────────────────────────────────────────
  {
    id: 'ng-yam-porridge',
    name: 'Yam porridge',
    names: [
      { name: 'Àsáró', lang: 'yo' },
      { name: 'Yam pottage', lang: 'en-NG' },
    ],
    category: 'Yam and plantain',
    countries: NG,
    ingredients: [
      i(YAM, 1000, 'yam'),
      i(PALM_OIL, 100, 'palm oil'),
      i(RED_PEPPER, 150, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(ONION, 100, 'onion'),
      i(CRAYFISH, 15, 'ground dried crayfish', DRIED),
      i(SPINACH_BOILED, 100, 'leafy greens'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 6, 'salt'),
      water(500),
    ],
    yield: 0.8,
    cooked: true,
    servings: [{ label: '1 plate', grams: 350, typical: true }, COOKING_SPOON],
  },
  {
    id: 'ng-boiled-yam',
    name: 'Boiled yam',
    names: [{ name: 'Yam', lang: 'pcm' }],
    category: 'Yam and plantain',
    countries: NG,
    ingredients: [i(YAM_BOILED, 100, 'yam, boiled')],
    yield: 1,
    // Made from a food that's already cooked: its measured vitamins stand
    cooked: false,
    servings: [{ label: '1 slice', grams: 100, typical: true }],
  },
  {
    id: 'ng-fried-yam',
    name: 'Fried yam',
    names: [
      { name: 'Dùndú', lang: 'yo' },
      { name: 'Yam chips', lang: 'en-NG' },
    ],
    category: 'Yam and plantain',
    countries: NG,
    ingredients: [
      i(YAM, 1000, 'yam'),
      i(SALT, 5, 'salt'),
      i(VEG_OIL, 80, 'vegetable oil (absorbed in frying)'),
    ],
    yield: 0.8,
    cooked: true,
    servings: [
      { label: '1 portion', grams: 150, typical: true },
      { label: '1 piece', grams: 40 },
    ],
  },
  {
    id: 'ng-dodo',
    name: 'Dodo',
    names: [
      { name: 'Dòdò', lang: 'yo' },
      { name: 'Fried plantain', lang: 'en-NG' },
    ],
    category: 'Yam and plantain',
    countries: NG,
    ingredients: [i(PLANTAIN_FRIED, 100, 'ripe plantain, fried')],
    yield: 1,
    // Made from a food that's already cooked: its measured vitamins stand
    cooked: false,
    servings: [
      { label: '1 portion', grams: 100, typical: true },
      { label: '1 slice', grams: 20 },
    ],
  },
  {
    id: 'ng-boli',
    name: 'Boli',
    names: [
      { name: 'Bọ̀lì', lang: 'yo' },
      { name: 'Roasted plantain', lang: 'en-NG' },
    ],
    category: 'Yam and plantain',
    countries: NG,
    ingredients: [i(PLANTAIN_RIPE, 100, 'ripe plantain')],
    // Roasted over charcoal: some water dries off
    yield: 0.85,
    cooked: true,
    servings: [
      { label: '1 whole plantain', grams: 200, typical: true },
      { label: '1 half plantain', grams: 100 },
    ],
  },
  {
    id: 'ng-yam-and-egg-sauce',
    name: 'Yam and egg sauce',
    names: [
      { name: 'Yam and egg', lang: 'en-NG' },
      { name: 'Yam and egg stew', lang: 'en-NG' },
    ],
    category: 'Yam and plantain',
    countries: NG,
    ingredients: [
      i(YAM_BOILED, 700, 'boiled yam'),
      i(EGG, 250, 'eggs'),
      i(TOMATO, 200, 'tomatoes'),
      i(RED_PEPPER, 80, 'red bell pepper (tatashe)'),
      i(ONION, 80, 'onion'),
      i(SCOTCH_BONNET, 8, 'scotch bonnet (ata rodo)'),
      i(VEG_OIL, 50, 'vegetable oil'),
      i(BOUILLON, 4, 'seasoning cubes'),
      i(SALT, 3, 'salt'),
    ],
    yield: 0.92,
    cooked: true,
    servings: [{ label: '1 plate', grams: 400, typical: true }],
  },
  {
    id: 'ng-abacha',
    name: 'Abacha',
    names: [
      { name: 'Abacha ncha', lang: 'ig' },
      { name: 'African salad', lang: 'en-NG' },
    ],
    category: 'Yam and plantain',
    countries: NG,
    ingredients: [
      i(CASSAVA, 600, 'shredded cassava (abacha), soaked'),
      i(PALM_OIL, 110, 'palm oil'),
      i(MACKEREL, 200, 'fried mackerel'),
      i(GARDEN_EGG, 100, 'garden eggs'),
      i(ONION, 80, 'onion'),
      i(SCOTCH_BONNET, 10, 'scotch bonnet (ata rodo)'),
      i(CRAYFISH, 20, 'ground dried crayfish', DRIED),
      i(BOUILLON, 8, 'seasoning cubes'),
      i(SALT, 3, 'salt'),
    ],
    // Without ugba (oil bean), which the database lacks
    yield: 1,
    cooked: true,
    servings: [
      { label: '1 plate', grams: 250, typical: true },
      { label: '1 small plate', grams: 150 },
    ],
  },

  // ── Meat and snacks ───────────────────────────────────────────────────────
  {
    id: 'ng-suya',
    name: 'Suya',
    names: [
      { name: 'Tsire', lang: 'ha' },
      { name: 'Beef suya', lang: 'en-NG' },
    ],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(BEEF, 1000, 'beef, thinly sliced'),
      i(PEANUTS, 80, 'roasted groundnut powder (yaji)'),
      i(CAYENNE, 15, 'ground chili (yaji)'),
      i(PAPRIKA, 10, 'paprika (yaji)'),
      i(GINGER, 5, 'ginger'),
      i(GARLIC_POWDER, 5, 'garlic powder'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      i(GROUNDNUT_OIL, 30, 'groundnut oil'),
    ],
    // Grilled: meat loses about a third of its weight
    yield: 0.65,
    cooked: true,
    servings: [
      { label: '1 wrap (paper)', grams: 150, typical: true },
      { label: '1 stick', grams: 50 },
    ],
  },
  {
    id: 'ng-puff-puff',
    name: 'Puff-puff',
    names: [{ name: 'Puff puff', lang: 'en-NG' }],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(FLOUR, 500, 'flour'),
      i(SUGAR, 100, 'sugar'),
      i(YEAST, 7, 'yeast'),
      i(NUTMEG, 2, 'nutmeg'),
      i(SALT, 3, 'salt'),
      water(350),
      i(VEG_OIL, 120, 'vegetable oil (absorbed in frying)'),
    ],
    yield: 0.85,
    cooked: true,
    servings: [{ label: '1 ball', grams: 30, typical: true }],
  },
  {
    id: 'ng-chin-chin',
    name: 'Chin chin',
    names: [{ name: 'Chinchin', lang: 'en-NG' }],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(FLOUR, 500, 'flour'),
      i(SUGAR, 120, 'sugar'),
      i(MARGARINE, 100, 'margarine'),
      i(EGG, 50, 'egg'),
      i(MILK_POWDER, 30, 'powdered milk'),
      i(NUTMEG, 2, 'nutmeg'),
      water(120),
      i(VEG_OIL, 100, 'vegetable oil (absorbed in frying)'),
    ],
    yield: 0.8,
    cooked: true,
    servings: [
      { label: '1 handful', grams: 30, typical: true },
      { label: '1 cup', grams: 100 },
    ],
  },
  {
    id: 'ng-chicken-suya',
    name: 'Chicken suya',
    names: [{ name: 'Tsiren kaza', lang: 'ha' }],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(CHICKEN_LEAN, 1000, 'chicken, off the bone'),
      i(PEANUTS, 80, 'roasted groundnut powder (yaji)'),
      i(CAYENNE, 15, 'ground chili (yaji)'),
      i(PAPRIKA, 10, 'paprika (yaji)'),
      i(GINGER, 5, 'ginger'),
      i(GARLIC_POWDER, 5, 'garlic powder'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      i(GROUNDNUT_OIL, 30, 'groundnut oil'),
    ],
    // Grilled: meat loses about a third of its weight
    yield: 0.68,
    cooked: true,
    servings: [
      { label: '1 wrap (paper)', grams: 150, typical: true },
      { label: '1 stick', grams: 50 },
    ],
  },
  {
    id: 'ng-kilishi',
    name: 'Kilishi',
    names: [
      { name: 'Kilishi', lang: 'ha' },
      { name: 'Nigerian beef jerky', lang: 'en-NG' },
    ],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(BEEF_LEAN, 1000, 'lean beef, in thin sheets'),
      i(PEANUT_CAKE, 90, 'groundnut paste (labu)'),
      i(CAYENNE, 15, 'ground chili (yaji)'),
      i(PAPRIKA, 10, 'paprika (yaji)'),
      i(GINGER, 5, 'ginger'),
      i(GARLIC_POWDER, 5, 'garlic powder'),
      i(ONION, 50, 'onion'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      i(GROUNDNUT_OIL, 25, 'groundnut oil'),
    ],
    // Sun-dried, then roasted: about 7 to 11% water is left
    yield: 0.35,
    cooked: true,
    servings: [
      { label: '1 sheet', grams: 30, typical: true },
      { label: '1 pack', grams: 100 },
    ],
  },
  {
    id: 'ng-asun',
    name: 'Asun',
    names: [
      { name: 'Àsun', lang: 'yo' },
      { name: 'Peppered goat', lang: 'en-NG' },
      { name: 'Spicy roasted goat', lang: 'en-NG' },
    ],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(GOAT, 1000, 'goat meat'),
      i(ONION, 150, 'onion'),
      i(SCOTCH_BONNET, 50, 'scotch bonnet (ata rodo)'),
      i(RED_PEPPER, 100, 'red bell pepper (tatashe)'),
      i(VEG_OIL, 50, 'vegetable oil'),
      i(GINGER, 10, 'ginger'),
      i(GARLIC, 10, 'garlic'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
    ],
    // Grilled, then tossed in pepper sauce
    yield: 0.6,
    cooked: true,
    servings: [
      { label: '1 portion', grams: 150, typical: true },
      { label: '1 small portion', grams: 80 },
    ],
  },
  {
    id: 'ng-nkwobi',
    name: 'Nkwobi',
    names: [
      { name: 'Nkwobi', lang: 'ig' },
      { name: 'Spicy cow foot', lang: 'en-NG' },
    ],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      standIn(COW_FOOT, 900, 'cooked cow foot, off the bone', "pig's feet"),
      i(PALM_OIL, 160, 'palm oil'),
      i(ONION, 60, 'onion'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(CRAYFISH, 15, 'ground dried crayfish', DRIED),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 4, 'salt'),
      water(60),
    ],
    yield: 1,
    cooked: true,
    servings: [
      { label: '1 portion', grams: 200, typical: true },
      { label: '1 small bowl', grams: 120 },
    ],
  },
  {
    id: 'ng-gizdodo',
    name: 'Gizdodo',
    names: [
      { name: 'Gizzard and plantain', lang: 'en-NG' },
      { name: 'Dodo gizzard', lang: 'en-NG' },
    ],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(GIZZARD, 500, 'chicken gizzards'),
      i(PLANTAIN_FRIED, 500, 'ripe plantain, fried'),
      i(RED_PEPPER, 300, 'red bell pepper (tatashe)'),
      i(SCOTCH_BONNET, 20, 'scotch bonnet (ata rodo)'),
      i(ONION, 150, 'onion'),
      i(VEG_OIL, 60, 'vegetable oil'),
      i(BOUILLON, 10, 'seasoning cubes'),
      i(SALT, 4, 'salt'),
      i(CURRY, 3, 'curry powder'),
      i(THYME, 2, 'dried thyme'),
    ],
    yield: 0.78,
    cooked: true,
    servings: [
      { label: '1 portion', grams: 200, typical: true },
      { label: '1 cooking spoon', grams: 60 },
    ],
  },
  {
    id: 'ng-meat-pie',
    name: 'Nigerian meat pie',
    names: [
      { name: 'Meat pie', lang: 'en-NG' },
      { name: 'Meatpie', lang: 'en-NG' },
    ],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(FLOUR, 500, 'flour'),
      i(MARGARINE, 250, 'margarine'),
      i(EGG, 50, 'egg'),
      i(BEEF_MINCE, 250, 'minced beef'),
      i(POTATO, 200, 'potatoes'),
      i(CARROT, 100, 'carrots'),
      i(ONION, 80, 'onion'),
      i(VEG_OIL, 20, 'vegetable oil'),
      i(BOUILLON, 8, 'seasoning cubes'),
      i(SALT, 5, 'salt'),
      i(CURRY, 3, 'curry powder'),
      i(THYME, 2, 'dried thyme'),
      water(200),
    ],
    yield: 0.85,
    cooked: true,
    servings: [
      { label: '1 pie', grams: 140, typical: true },
      { label: '1 small pie', grams: 90 },
    ],
  },
  {
    id: 'ng-egg-roll',
    name: 'Nigerian egg roll',
    names: [
      { name: 'Egg roll', lang: 'en-NG' },
      { name: 'Egg rolls', lang: 'en-NG' },
    ],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(FLOUR, 400, 'flour'),
      i(SUGAR, 60, 'sugar'),
      i(MARGARINE, 50, 'margarine'),
      i(EGG_BOILED, 400, 'boiled eggs'),
      i(YEAST, 5, 'yeast'),
      i(NUTMEG, 1, 'nutmeg'),
      i(SALT, 3, 'salt'),
      water(200),
      i(VEG_OIL, 90, 'vegetable oil (absorbed in frying)'),
    ],
    yield: 0.92,
    cooked: true,
    servings: [{ label: '1 egg roll', grams: 130, typical: true }],
  },
  {
    id: 'ng-buns',
    name: 'Nigerian buns',
    names: [
      { name: 'Buns', lang: 'en-NG' },
      { name: 'Fried buns', lang: 'en-NG' },
    ],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(FLOUR, 500, 'flour'),
      i(SUGAR, 120, 'sugar'),
      i(MARGARINE, 60, 'margarine'),
      i(EGG, 50, 'egg'),
      i(MILK_POWDER, 20, 'powdered milk'),
      i(NUTMEG, 2, 'nutmeg'),
      i(SALT, 3, 'salt'),
      water(200),
      i(VEG_OIL, 95, 'vegetable oil (absorbed in frying)'),
    ],
    yield: 0.87,
    cooked: true,
    servings: [{ label: '1 bun', grams: 50, typical: true }],
  },
  {
    id: 'ng-masa',
    name: 'Masa',
    names: [
      { name: 'Masa', lang: 'ha' },
      { name: 'Waina', lang: 'ha' },
      { name: 'Rice cake (masa)', lang: 'en-NG' },
    ],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(RICE_WHITE, 500, 'soft white rice'),
      i(SUGAR, 30, 'sugar'),
      i(YEAST, 7, 'yeast'),
      i(SALT, 4, 'salt'),
      water(600),
      i(VEG_OIL, 50, 'vegetable oil (for frying)'),
    ],
    yield: 0.88,
    cooked: true,
    servings: [{ label: '1 piece', grams: 50, typical: true }],
  },
  {
    id: 'ng-kuli-kuli',
    name: 'Kuli-kuli',
    names: [
      { name: 'Kuli kuli', lang: 'ha' },
      { name: 'Groundnut cake', lang: 'en-NG' },
    ],
    category: 'Meat and snacks',
    countries: NG,
    ingredients: [
      i(PEANUT_CAKE, 950, 'groundnuts, most of the oil pressed out'),
      i(GINGER, 15, 'ginger'),
      i(CAYENNE, 5, 'ground chili'),
      i(SALT, 10, 'salt'),
    ],
    // Fried crisp in its own oil
    yield: 1,
    cooked: true,
    servings: [
      { label: '1 handful', grams: 30, typical: true },
      { label: '1 piece', grams: 10 },
    ],
  },

  // ── Pap and drinks ────────────────────────────────────────────────────────
  {
    id: 'ng-pap',
    name: 'Pap',
    names: [
      { name: 'Ògì', lang: 'yo' },
      { name: 'Akamụ', lang: 'ig' },
      { name: 'Ogi', lang: 'en-NG' },
    ],
    category: 'Pap and drinks',
    countries: NG,
    // Fermented maize starch, cooked with boiling water; no sugar or milk
    // (log those on their own)
    ingredients: [i(CORN_FLOUR, 100, 'maize (ogi)'), water(900)],
    yield: 1,
    cooked: true,
    servings: [
      { label: '1 bowl', grams: 300, typical: true },
      { label: '1 cup', grams: 250 },
    ],
  },
  {
    id: 'ng-garri-soaked',
    name: 'Soaked garri',
    names: [
      { name: 'Garri soakings', lang: 'en-NG' },
      { name: 'Drinking garri', lang: 'en-NG' },
    ],
    category: 'Pap and drinks',
    countries: NG,
    ingredients: [
      i(GARRI, 80, 'garri'),
      i(SUGAR, 15, 'sugar'),
      i(MILK_POWDER, 10, 'powdered milk'),
      water(250),
    ],
    yield: 1,
    cooked: false,
    servings: [{ label: '1 bowl', grams: 350, typical: true }],
  },
  {
    id: 'ng-zobo',
    name: 'Zobo',
    names: [
      { name: 'Zobo drink', lang: 'en-NG' },
      { name: 'Hibiscus drink', lang: 'en-NG' },
    ],
    category: 'Pap and drinks',
    countries: NG,
    ingredients: [
      i(HIBISCUS, 900, 'hibiscus (zobo) leaves, brewed'),
      i(SUGAR, 80, 'sugar'),
      i(PINEAPPLE, 50, 'pineapple'),
      i(GINGER, 5, 'ginger'),
    ],
    yield: 1,
    cooked: true,
    servings: [
      { label: '1 bottle (50 cl)', grams: 500, typical: true },
      { label: '1 cup', grams: 250 },
    ],
  },
  {
    id: 'ng-kunu',
    name: 'Kunu',
    names: [
      { name: 'Kunun zaki', lang: 'ha' },
      { name: 'Millet drink', lang: 'en-NG' },
    ],
    category: 'Pap and drinks',
    countries: NG,
    ingredients: [
      i(MILLET, 100, 'millet'),
      i(SUGAR, 60, 'sugar'),
      i(GINGER, 10, 'ginger'),
      water(900),
    ],
    yield: 1,
    cooked: true,
    servings: [
      { label: '1 bottle (50 cl)', grams: 500, typical: true },
      { label: '1 cup', grams: 250 },
    ],
  },
  {
    id: 'ng-fura-da-nono',
    name: 'Fura da nono',
    names: [
      { name: 'Fura da nono', lang: 'ha' },
      { name: 'Fura de nunu', lang: 'ha' },
      { name: 'Fura', lang: 'en-NG' },
    ],
    category: 'Pap and drinks',
    countries: NG,
    ingredients: [
      i(YOGURT, 700, 'fermented milk (nono)'),
      i(MILLET_FLOUR, 150, 'millet balls (fura)'),
      i(SUGAR, 50, 'sugar'),
      i(GINGER, 3, 'ginger'),
      water(250),
    ],
    yield: 1,
    cooked: true,
    servings: [
      { label: '1 bowl', grams: 350, typical: true },
      { label: '1 cup', grams: 250 },
    ],
  },
];
