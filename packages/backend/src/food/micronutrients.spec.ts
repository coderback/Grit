import { readFileSync } from 'fs';
import { join } from 'path';
import { nutrientRows } from './food-db.service';
import {
  estimateMicronutrients,
  ingredientShares,
  micronutrientModel,
} from './micronutrients';
import type { NutrientCode, NutrientValues } from './nutrients';

// Written by `python -m micronutrients.train`: what the Python side, which
// was tested on held-out brands, reads and estimates
const cases = JSON.parse(
  readFileSync(join(__dirname, '__fixtures__/micronutrients.json'), 'utf8'),
) as {
  lists: [string, [string, number][]][];
  foods: {
    name: string;
    ingredients: string;
    nutrients: NutrientValues;
    estimates: Partial<Record<NutrientCode, [number, number, number]>>;
  }[];
};

const macros = { kcal: 400, protein_g: 25, carbs_g: 2, fat_g: 33 };
const cheddar = {
  name: 'Cheddar cheese',
  ingredients: 'Pasteurized milk, cheese cultures, salt, enzymes',
  nutrients: macros,
};

describe('reading an ingredients list', () => {
  it.each(cases.lists)('reads %j as the Python side does', (text, want) => {
    const got = ingredientShares(text);
    expect(got.map((s) => s.words.join(' '))).toEqual(want.map(([w]) => w));
    got.forEach((s, i) => expect(s.share).toBeCloseTo(want[i][1], 5));
  });
});

describe('estimating what a label leaves out', () => {
  it('gives the same answers as the tested model', () => {
    let answered = 0;
    for (const food of cases.foods) {
      const got = estimateMicronutrients(food);
      expect([food.name, Object.keys(got).sort()]).toEqual([
        food.name,
        Object.keys(food.estimates).sort(),
      ]);
      for (const [code, want] of Object.entries(food.estimates)) {
        const { amount, low, high } = got[code as NutrientCode]!;
        [amount, low, high].forEach((v, i) => {
          // Four significant figures are kept
          expect(Math.abs(v - want[i])).toBeLessThanOrEqual(
            Math.abs(want[i]) * 6e-4 + 1e-9,
          );
        });
        answered++;
      }
    }
    expect(answered).toBeGreaterThan(50);
  });

  it('keeps each range in order', () => {
    for (const food of cases.foods) {
      for (const e of Object.values(estimateMicronutrients(food))) {
        expect(e.low).toBeLessThanOrEqual(e.amount);
        expect(e.high).toBeGreaterThanOrEqual(e.amount);
        expect(e.low).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('never covers a value the label gives', () => {
    for (const code of Object.keys(micronutrientModel().model.nutrients)) {
      const nutrients = { ...macros, [code]: 1 };
      expect(
        estimateMicronutrients({ ...cheddar, nutrients }),
      ).not.toHaveProperty(code);
    }
  });

  it('says nothing without a list it can read, or the main macros', () => {
    expect(estimateMicronutrients(cheddar)).not.toEqual({});
    for (const ingredients of [
      null,
      '',
      'Säilöntäaine, kuorittu maito, hapate',
      '???',
    ]) {
      expect(estimateMicronutrients({ ...cheddar, ingredients })).toEqual({});
    }
    expect(
      estimateMicronutrients({ ...cheddar, nutrients: { kcal: 400 } }),
    ).toEqual({});
  });

  it('is only for packaged foods', () => {
    const food = { ...cheddar, basis: 'label' as const };
    const bases = (kind: string) =>
      new Set(nutrientRows({ ...food, kind }).map((r) => r.basis));
    expect(bases('branded')).toEqual(new Set(['label', 'estimated']));
    expect(bases('generic')).toEqual(new Set(['label']));
  });
});
