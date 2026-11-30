import {
  checkForm,
  contributePayload,
  emptyForm,
  formFromDraft,
  isUnverifiedUserFood,
  labelFood,
  outcomeMessage,
  parseNumber,
  verifiedShareText,
  type LabelDraft,
} from '@/lib/foodTrust';

const draft: LabelDraft = {
  name: null,
  brand: 'Quorbix',
  servingLabel: '1 bar',
  servingGrams: 40,
  servingKcal: 172,
  nutrients: { kcal: 430, protein_g: 8, carbs_g: 60, fat_g: 17, sodium_mg: 200 },
  ingredients: 'Oats, honey',
  problems: [],
  scaledFromServing: false,
};

describe('the add-product form', () => {
  it('fills from a reading, keeping a name the user typed', () => {
    const form = formFromDraft(draft, { ...emptyForm(), name: 'Oat bar' });
    expect(form).toMatchObject({ name: 'Oat bar', brand: 'Quorbix', servingLabel: '1 bar', servingGrams: '40', servingKcal: 172 });
    expect(form.values).toMatchObject({ kcal: '430', protein_g: '8', sugars_g: '', sodium_mg: '200' });
  });

  it('reads decimals with a comma too', () => {
    expect(parseNumber('12,5')).toBe(12.5);
    expect(parseNumber(' ')).toBeUndefined();
    expect(parseNumber('-1')).toBeUndefined();
    expect(parseNumber('abc')).toBeUndefined();
  });

  it('needs a name and the four main values', () => {
    expect(checkForm(formFromDraft(draft))).toEqual({ ok: false, message: "Add the product's name." });
    const noFat = formFromDraft(draft, { ...emptyForm(), name: 'Oat bar' });
    noFat.values.fat_g = '';
    expect(checkForm(noFat)).toEqual({ ok: false, message: 'Add the fat per 100 g from the label.' });
    const ok = checkForm(formFromDraft(draft, { ...emptyForm(), name: 'Oat bar' }));
    expect(ok).toEqual({ ok: true, values: { kcal: 430, protein_g: 8, carbs_g: 60, fat_g: 17, sodium_mg: 200 } });
  });

  it('sends the serving only with its weight', () => {
    const form = formFromDraft(draft, { ...emptyForm(), name: 'Oat bar' });
    const body = contributePayload('9900000000017', form, { kcal: 430 }, { shareOff: true, country: 'GB' });
    expect(body).toMatchObject({ servingLabel: '1 bar', servingGrams: 40, servingKcal: 172, shareOff: true, country: 'GB' });
    const noWeight = contributePayload('9900000000017', { ...form, servingGrams: '' }, { kcal: 430 }, { shareOff: false });
    expect(noWeight.servingLabel).toBeUndefined();
    expect(noWeight.servingKcal).toBeUndefined();
  });

  it('logs just for the user from the label, per 100 g with its serving', () => {
    const form = formFromDraft(draft, { ...emptyForm(), name: 'Oat bar' });
    expect(labelFood('9900000000017', form, { kcal: 430, protein_g: 8, carbs_g: 60, fat_g: 17 })).toMatchObject({
      offId: 'label:9900000000017',
      calories: 430,
      servings: [{ label: '1 bar', grams: 40, typical: true }],
    });
  });
});

describe('trust', () => {
  it('spots products nobody has checked', () => {
    expect(isUnverifiedUserFood({ source: 'user', verified: false })).toBe(true);
    expect(isUnverifiedUserFood({ source: 'user', verified: true })).toBe(false);
    expect(isUnverifiedUserFood({ source: 'off', verified: false })).toBe(false);
  });

  it("states this week's verified share", () => {
    expect(verifiedShareText(25, 23)).toBe("92% of this week's logs are verified");
    expect(verifiedShareText(0, 0)).toBeNull();
    expect(verifiedShareText(undefined, undefined)).toBeNull();
  });

  it('explains each outcome', () => {
    expect(outcomeMessage({ outcome: 'verified', held: false })).toContain('verified');
    expect(outcomeMessage({ outcome: 'differs', held: true })).toContain('hidden from search');
  });
});
