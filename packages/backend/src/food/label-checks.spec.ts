import { checkLabel, readingsAgree } from './label-checks';

// A digestive biscuit, per 100 g, as printed on a UK label
const biscuit = {
  kcal: 483,
  protein_g: 7.1,
  carbs_g: 62.8,
  sugars_g: 16.6,
  fat_g: 21.5,
  sat_fat_g: 10,
  fibre_g: 3.6,
  sodium_mg: 520,
};
const codes = (values: Parameters<typeof checkLabel>[0], serving = {}) =>
  checkLabel(values, serving).map((p) => p.code);

describe('checkLabel', () => {
  it('passes a real label', () => {
    expect(codes(biscuit, { grams: 15, kcal: 72 })).toEqual([]);
  });

  it('catches energy that does not match the macros', () => {
    // A misread 183 kcal instead of 483
    expect(codes({ ...biscuit, kcal: 183 })).toEqual(['energy']);
  });

  it('accepts labels that count fibre and ones that do not', () => {
    // 4·10 + 4·50 + 9·3 = 267; with 15 g fibre at 2 kcal/g, 297
    const bran = {
      kcal: 297,
      protein_g: 10,
      carbs_g: 50,
      fat_g: 3,
      fibre_g: 15,
    };
    expect(codes(bran)).toEqual([]);
    expect(codes({ ...bran, kcal: 267 })).toEqual([]);
  });

  it('allows a few kcal of slack for foods with almost none', () => {
    expect(codes({ kcal: 0.3, protein_g: 0, carbs_g: 0, fat_g: 0 })).toEqual(
      [],
    );
    expect(codes({ kcal: 8, protein_g: 0, carbs_g: 0.1, fat_g: 0 })).toEqual(
      [],
    );
  });

  it('catches values past physical limits', () => {
    expect(codes({ ...biscuit, protein_g: 120, kcal: 1000 })).toEqual(
      expect.arrayContaining(['limits', 'macros_total']),
    );
    expect(codes({ ...biscuit, sodium_mg: 52_000 })).toEqual(['limits']);
  });

  it('catches parts bigger than their whole', () => {
    expect(codes({ ...biscuit, sugars_g: 70 })).toEqual(['sugars']);
    expect(codes({ ...biscuit, sat_fat_g: 25 })).toEqual(['sat_fat']);
  });

  it('checks the serving against the per-100 g values', () => {
    // 15 g of a 483 kcal food is 72 kcal, not 150
    expect(codes(biscuit, { grams: 15, kcal: 150 })).toEqual([
      'serving_energy',
    ]);
    expect(codes(biscuit, { grams: 0 })).toEqual(['serving_size']);
    expect(codes(biscuit, { grams: 5000 })).toEqual(['serving_size']);
  });

  it('explains each problem', () => {
    const [problem] = checkLabel({ ...biscuit, kcal: 183 });
    expect(problem.message).toContain("doesn't match the macros");
  });
});

describe('readingsAgree', () => {
  it('agrees within rounding and small misreads', () => {
    expect(readingsAgree(biscuit, { ...biscuit, kcal: 480, fat_g: 21 })).toBe(
      true,
    );
    expect(
      readingsAgree(
        { kcal: 2, protein_g: 0, carbs_g: 0.5, fat_g: 0 },
        { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
      ),
    ).toBe(true);
  });

  it('disagrees on a different product or a wrong column', () => {
    // Per serving (15 g) read as per 100 g
    expect(
      readingsAgree(biscuit, {
        kcal: 72,
        protein_g: 1.1,
        carbs_g: 9.4,
        fat_g: 3.2,
      }),
    ).toBe(false);
    expect(readingsAgree(biscuit, { ...biscuit, fat_g: 28 })).toBe(false);
  });
});
