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
 * Known gaps, which make some values approximate:
 * - palm oil is USDA's refined palm oil, which has none of red palm oil's
 *   beta-carotene, so vitamin A in palm oil dishes is understated;
 * - dried crayfish and stockfish are fresh crayfish and cod scaled to dry
 *   weight (see `concentrate`);
 * - locust beans (iru, ogiri), ogbono, uziza and bitter leaf aren't in the
 *   database: left out where they're a seasoning, and dishes built on them
 *   wait until they are;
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

// Dried crayfish and stockfish: fresh is about 80% water, dried 10–15%
const DRIED = 4.5;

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

  // ── Meat and snacks ───────────────────────────────────────────────────────
  {
    id: 'ng-suya',
    name: 'Suya',
    names: [{ name: 'Tsire', lang: 'ha' }],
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
];
