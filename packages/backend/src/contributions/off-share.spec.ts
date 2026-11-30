import { offConfigured, offFields, shareWithOff } from './off-share';
import { isShopCode } from './contributions.service';

describe('Open Food Facts sharing', () => {
  const product = {
    barcode: '9900000000017',
    name: 'Oat bar',
    brand: 'Test',
    servingLabel: '1 bar',
    servingGrams: 30,
    nutrients: {
      kcal: 400,
      protein_g: 10,
      carbs_g: 60,
      fat_g: 12,
      sodium_mg: 150,
    },
    ingredients: 'Oats, honey',
  };

  it('sends values per 100 g, with units, and nothing about the user', () => {
    const f = offFields(product);
    expect(f).toMatchObject({
      code: '9900000000017',
      product_name: 'Oat bar',
      brands: 'Test',
      serving_size: '1 bar (30 g)',
      nutrition_data_per: '100g',
      'nutriment_energy-kcal': '400',
      'nutriment_energy-kcal_unit': 'kcal',
      nutriment_sodium: '150',
      nutriment_sodium_unit: 'mg',
      ingredients_text: 'Oats, honey',
    });
    expect(Object.keys(f).some((k) => /user|email/i.test(k))).toBe(false);
  });

  it('sends nothing without GRIT’s Open Food Facts account', async () => {
    expect(offConfigured({})).toBe(false);
    await expect(shareWithOff(product, {})).resolves.toBe(false);
  });
});

describe('isShopCode', () => {
  it("spots shops' own codes", () => {
    expect(isShopCode('2012345678901')).toBe(true); // in-store EAN
    expect(isShopCode('0212345678901')).toBe(true); // UPC random weight
    expect(isShopCode('0412345678901')).toBe(true); // UPC in-store
    expect(isShopCode('5000159407236')).toBe(false);
    expect(isShopCode('0049000028911')).toBe(false);
  });
});
