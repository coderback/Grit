import type { PoolClient } from 'pg';
import { recipesJob } from './jobs';
import { runJob } from './run';
import { WATER, type Recipe } from './sources/recipes';
import { testSchema } from './test-db';
import { changedAnything } from './writer';

// Runs against DATABASE_URL, in a schema of its own (see test-db.ts), with
// made-up ingredient foods standing in for USDA's

let db: Awaited<ReturnType<typeof testSchema>>;
let client: PoolClient;

async function food(
  id: string,
  name: string,
  nutrients: Record<string, number>,
) {
  await client.query(
    `INSERT INTO foods (id, name, kind, countries, quality, "sourceQuality", verified, source, "searchText", "updatedAt")
     VALUES ($1, $2, 'generic', '{us}', 1, 1, true, 'fdc', lower($2), now())`,
    [id, name],
  );
  for (const [nutrient, amount] of Object.entries(nutrients)) {
    await client.query(
      `INSERT INTO food_nutrients ("foodId", nutrient, amount, basis) VALUES ($1, $2, $3, 'measured')`,
      [id, nutrient, amount],
    );
  }
}

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'ng-test-beans',
  name: 'Test beans porridge',
  names: [
    { name: 'Ẹ̀wà', lang: 'yo' },
    { name: 'Wake', lang: 'ha' },
  ],
  category: 'Beans',
  countries: ['ng'],
  ingredients: [
    { food: 'fdc_test-beans', grams: 500, label: 'beans' },
    { food: 'fdc_test-palm-oil', grams: 50, label: 'palm oil' },
    { food: WATER, grams: 1450, label: 'water' },
  ],
  yield: 0.75,
  cooked: true,
  servings: [
    { label: '1 plate', grams: 300, typical: true },
    { label: '1 cooking spoon', grams: 60 },
  ],
  ...over,
});

beforeAll(async () => {
  db = await testSchema('recipes');
  client = await db.pool.connect();
  await food('fdc_test-beans', 'Test cowpeas, raw', {
    kcal: 336,
    protein_g: 23.5,
    carbs_g: 60,
    fat_g: 1.3,
    iron_mg: 8.3,
    vit_c_mg: 1.5,
  });
  await food('fdc_test-palm-oil', 'Test palm oil', {
    kcal: 884,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 100,
    iron_mg: 0.01,
  });
  await food(WATER, 'Water, tap', { kcal: 0, sodium_mg: 4 });
});

afterAll(async () => {
  client?.release();
  await db?.drop();
});

describe('importing recipes', () => {
  it('writes each dish with its values, names, portions and components, and a re-run changes nothing', async () => {
    const job = recipesJob(client, () => {}, [recipe()]);
    const first = await runJob(client, job);
    expect(first).toMatchObject({ read: 1, foodsInserted: 1 });

    const { rows } = await client.query<{ kcal: number; names: string[] }>(
      `SELECT f.name, f.kind, f.source, f.countries, f.verified, f."coreText" IS NOT NULL AS core,
              (SELECT amount FROM food_nutrients WHERE "foodId" = f.id AND nutrient = 'kcal') AS kcal,
              (SELECT basis FROM food_nutrients WHERE "foodId" = f.id AND nutrient = 'kcal') AS basis,
              (SELECT count(*)::int FROM food_nutrients WHERE "foodId" = f.id AND nutrient = 'vit_c_mg') AS vit_c,
              (SELECT array_agg(name) FROM food_names WHERE "foodId" = f.id) AS names,
              (SELECT array_agg(label || ':' || grams || ':' || typical ORDER BY grams) FROM food_servings WHERE "foodId" = f.id) AS servings
       FROM foods f WHERE f.id = 'grit_ng-test-beans'`,
    );
    // (500 × 3.36 + 50 × 8.84) kcal over 2,000 g × 0.75
    expect(rows[0]).toMatchObject({
      name: 'Test beans porridge',
      kind: 'dish',
      source: 'grit',
      countries: ['ng'],
      verified: false,
      core: true,
      basis: 'measured',
      vit_c: 0,
      servings: ['1 cooking spoon:60:false', '1 plate:300:true'],
    });
    // Sorted here: the database's collation orders "Ẹ̀wà" differently by locale
    expect([...rows[0].names].sort()).toEqual(['Wake', 'Ẹ̀wà']);
    expect(rows[0].kcal).toBeCloseTo((2122 / 1500) * 100, 1);

    const components = await client.query<{
      ingredientId: string;
      grams: number;
    }>(
      `SELECT "ingredientId", grams FROM food_components WHERE "dishId" = 'grit_ng-test-beans' ORDER BY "ingredientId"`,
    );
    // Grams of each per 100 g of the dish (1,500 g cooked)
    expect(
      components.rows.map((r) => [
        r.ingredientId,
        Math.round(r.grams * 100) / 100,
      ]),
    ).toEqual([
      [WATER, 96.67],
      ['fdc_test-beans', 33.33],
      ['fdc_test-palm-oil', 3.33],
    ]);

    const again = await runJob(
      client,
      recipesJob(client, () => {}, [recipe()]),
    );
    expect(changedAnything(again)).toBe(false);
  });

  it('drops an ingredient a recipe no longer uses', async () => {
    const lighter = recipe({
      ingredients: [
        { food: 'fdc_test-beans', grams: 500, label: 'beans' },
        { food: WATER, grams: 1500, label: 'water' },
      ],
    });
    await runJob(
      client,
      recipesJob(client, () => {}, [lighter]),
    );
    const { rows } = await client.query(
      `SELECT "ingredientId" FROM food_components WHERE "dishId" = 'grit_ng-test-beans' ORDER BY 1`,
    );
    expect(rows.map((r: { ingredientId: string }) => r.ingredientId)).toEqual([
      WATER,
      'fdc_test-beans',
    ]);
  });

  it('refuses to run without its ingredients, naming them', async () => {
    const job = recipesJob(client, () => {}, [
      recipe({
        ingredients: [{ food: 'fdc_test-yam', grams: 100, label: 'yam' }],
      }),
    ]);
    await expect(runJob(client, job)).rejects.toThrow('fdc_test-yam');
  });
});
