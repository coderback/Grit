import { toDraft, type LabelReading } from './label-read';

const reading = (over: Partial<LabelReading> = {}): LabelReading => ({
  readable: true,
  basis: 'per_100g',
  name: null,
  brand: null,
  servingLabel: '1 biscuit',
  servingGrams: 15,
  servingKcal: 72,
  energyKcal: 483,
  energyKj: 2022,
  protein: 7.1,
  carbs: 62.8,
  sugars: 16.6,
  fat: 21.5,
  satFat: 10,
  fibre: 3.6,
  saltG: 1.3,
  sodiumMg: null,
  ingredients: 'Wheat flour, vegetable oil, wholemeal  wheat flour',
  ...over,
});

describe('toDraft', () => {
  it('keeps a per-100 g label as read, with sodium from salt', () => {
    const d = toDraft(reading())!;
    expect(d.nutrients).toEqual({
      kcal: 483,
      protein_g: 7.1,
      carbs_g: 62.8,
      sugars_g: 16.6,
      fat_g: 21.5,
      sat_fat_g: 10,
      fibre_g: 3.6,
      sodium_mg: 520,
    });
    expect(d.servingGrams).toBe(15);
    expect(d.servingKcal).toBe(72);
    expect(d.ingredients).toBe(
      'Wheat flour, vegetable oil, wholemeal wheat flour',
    );
    expect(d.problems).toEqual([]);
    expect(d.scaledFromServing).toBe(false);
  });

  it('uses kJ when kcal is missing', () => {
    expect(toDraft(reading({ energyKcal: null }))!.nutrients.kcal).toBeCloseTo(
      483.3,
      1,
    );
  });

  it('scales a per-serving column to 100 g', () => {
    const d = toDraft(
      reading({
        basis: 'per_serving',
        servingGrams: 30,
        servingKcal: null,
        energyKcal: 120,
        protein: 3,
        carbs: 20,
        fat: 3,
        sugars: null,
        satFat: null,
        fibre: null,
        saltG: null,
        sodiumMg: 60,
      }),
    )!;
    expect(d.nutrients).toEqual({
      kcal: 400,
      protein_g: 10,
      carbs_g: 66.67,
      fat_g: 10,
      sodium_mg: 200,
    });
    expect(d.scaledFromServing).toBe(true);
    expect(d.servingKcal).toBeNull();
  });

  it('gives nothing for an unreadable photo or a serving column without a weight', () => {
    expect(toDraft(reading({ readable: false }))).toBeNull();
    expect(toDraft(reading({ basis: 'none' }))).toBeNull();
    expect(
      toDraft(reading({ basis: 'per_serving', servingGrams: null })),
    ).toBeNull();
    expect(toDraft(reading({ energyKcal: null, energyKj: null }))).toBeNull();
  });

  it('flags a reading that fails the checks', () => {
    const d = toDraft(reading({ energyKcal: 183, energyKj: null }))!;
    expect(d.problems.map((p) => p.code)).toContain('energy');
  });
});
