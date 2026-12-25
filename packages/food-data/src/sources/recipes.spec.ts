import { RECIPES_NG } from './recipes-ng';
import {
  HEAT_SENSITIVE,
  missingIngredients,
  recipeFoodId,
  recipeRecord,
  WATER,
  type IngredientValues,
  type Recipe,
} from './recipes';

const values: IngredientValues = new Map([
  // Per 100 g
  [
    'rice',
    {
      kcal: 360,
      protein_g: 7,
      carbs_g: 80,
      fat_g: 0.5,
      iron_mg: 1,
      vit_c_mg: 0,
      b1_mg: 0.5,
    },
  ],
  ['oil', { kcal: 884, protein_g: 0, carbs_g: 0, fat_g: 100 }],
  ['crayfish', { kcal: 77, protein_g: 16, carbs_g: 0, fat_g: 1, iron_mg: 0.8 }],
  [WATER, { kcal: 0, sodium_mg: 4 }],
]);

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'test-rice',
  name: 'Test rice',
  names: [{ name: 'Iresi', lang: 'yo' }],
  category: 'Rice dishes',
  countries: ['ng'],
  ingredients: [
    { food: 'rice', grams: 100, label: 'rice' },
    { food: 'oil', grams: 10, label: 'oil' },
    { food: WATER, grams: 190, label: 'water' },
  ],
  yield: 0.9,
  cooked: true,
  servings: [{ label: '1 plate', grams: 300, typical: true }],
  ...over,
});

describe('recipeRecord', () => {
  it('works out values per 100 g of the cooked dish', () => {
    // 300 g in the pot, 270 g cooked: (360 + 88.4) kcal over 270 g
    const { record } = recipeRecord(recipe(), values);
    expect(record.nutrients.kcal).toBeCloseTo((448.4 / 270) * 100, 1);
    expect(record.nutrients.fat_g).toBeCloseTo((10.5 / 270) * 100, 2);
    expect(record).toMatchObject({
      source: 'grit',
      externalId: 'test-rice',
      kind: 'dish',
      basis: 'measured',
      verified: false,
      countries: ['ng'],
      names: [{ name: 'Iresi', lang: 'yo' }],
      ingredients: 'rice, oil, water',
    });
  });

  it('leaves out heat-sensitive vitamins from cooked dishes only', () => {
    const ingredients = [
      { food: 'rice', grams: 100, label: 'rice' },
      { food: WATER, grams: 200, label: 'water' },
    ];
    const cooked = recipeRecord(recipe({ ingredients }), values).record
      .nutrients;
    for (const code of HEAT_SENSITIVE) expect(cooked[code]).toBeUndefined();
    const raw = recipeRecord(recipe({ ingredients, cooked: false }), values)
      .record.nutrients;
    // 0.5 mg in 270 g of dish
    expect(raw.b1_mg).toBeCloseTo((0.5 / 270) * 100, 3);
  });

  it('leaves out a nutrient the ingredients mostly lack, but not one water lacks', () => {
    // Oil (10 of 110 g of solids) has no iron: over 5%, so no iron
    expect(
      recipeRecord(recipe(), values).record.nutrients.iron_mg,
    ).toBeUndefined();
    // With little enough oil, the iron stands
    const lessOil = recipe({
      ingredients: [
        { food: 'rice', grams: 100, label: 'rice' },
        { food: 'oil', grams: 2, label: 'oil' },
        { food: WATER, grams: 190, label: 'water' },
      ],
    });
    expect(
      recipeRecord(lessOil, values).record.nutrients.iron_mg,
    ).toBeGreaterThan(0);
  });

  it('counts a dried ingredient as its fresh weight', () => {
    const r = recipe({
      ingredients: [
        {
          food: 'crayfish',
          grams: 10,
          label: 'dried crayfish',
          concentrate: 4.5,
        },
      ],
      yield: 1,
      cooked: false,
    });
    expect(recipeRecord(r, values).record.nutrients.protein_g).toBeCloseTo(
      72,
      1,
    );
  });

  it('counts a stand-in for calories and macros only, and says so', () => {
    const r = recipe({
      ingredients: [
        { food: 'rice', grams: 100, label: 'fonio', standIn: 'rice' },
      ],
      yield: 1,
      cooked: false,
    });
    const { record } = recipeRecord(r, values);
    expect(record.nutrients).toEqual({
      kcal: 360,
      protein_g: 7,
      carbs_g: 80,
      fat_g: 0.5,
    });
    expect(record.ingredients).toBe('fonio (counted as rice)');
  });

  it('gives each ingredient per 100 g of the dish, once', () => {
    const r = recipe({
      ingredients: [
        { food: 'rice', grams: 100, label: 'rice' },
        { food: 'rice', grams: 50, label: 'more rice' },
        { food: WATER, grams: 150, label: 'water' },
      ],
      yield: 1,
    });
    expect(recipeRecord(r, values).components).toEqual([
      { ingredientId: 'rice', grams: 50 },
      { ingredientId: WATER, grams: 50 },
    ]);
  });

  it('refuses a recipe with no ingredients or an impossible yield', () => {
    expect(() => recipeRecord(recipe({ ingredients: [] }), values)).toThrow(
      'yield',
    );
    expect(() => recipeRecord(recipe({ yield: 0 }), values)).toThrow('yield');
  });

  it('names the ingredients missing from the database', () => {
    const r = recipe({
      ingredients: [{ food: 'yam', grams: 1, label: 'yam' }],
    });
    expect(missingIngredients([recipe(), r], values)).toEqual(['yam']);
  });
});

describe('the Nigerian recipes', () => {
  it('have unique ids, sensible amounts and one typical portion each', () => {
    const ids = RECIPES_NG.map((r) => recipeFoodId(r));
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of RECIPES_NG) {
      expect(r.id).toMatch(/^ng-[a-z0-9-]+$/);
      expect(r.countries).toEqual(['ng']);
      // Kilishi dries to about a third of its weight
      expect(r.yield).toBeGreaterThan(0.3);
      expect(r.yield).toBeLessThanOrEqual(1);
      for (const i of r.ingredients) expect(i.grams).toBeGreaterThan(0);
      expect(r.servings.filter((s) => s.typical)).toHaveLength(1);
      for (const s of r.servings) expect(s.grams).toBeGreaterThan(0);
      for (const n of r.names) expect(n.lang).toMatch(/^(yo|ig|ha|pcm|en-NG)$/);
    }
  });
});
