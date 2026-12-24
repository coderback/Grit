import { Readable } from 'stream';
import {
  multiple,
  shippedPortions,
  withPortion,
  withPortions,
} from './portions';
import type { FoodRecord } from './record';

const food = (over: Partial<FoodRecord> = {}): FoodRecord => ({
  source: 'fdc',
  externalId: 'fndds:51101000',
  name: 'Bread, white',
  kind: 'generic',
  countries: ['us'],
  verified: true,
  nutrients: { kcal: 270 },
  basis: 'measured',
  quality: 1,
  fetchedAt: new Date('2024-10-31'),
  ...over,
});

const typical = (r: FoodRecord) => r.servings?.filter((s) => s.typical);

describe('portion defaults', () => {
  it('uses a household measure that is close', () => {
    const bread = food({
      servings: [
        { label: '1 serving', grams: 28, typical: true },
        { label: '1 thin slice', grams: 24 },
        { label: '1 regular slice', grams: 28 },
      ],
    });
    const out = withPortion(bread, 56);
    expect(typical(out)).toEqual([
      { label: '2 regular slices', grams: 56, typical: true },
    ]);
    // The survey's own guess is replaced; the measures stay
    expect(out.servings?.map((s) => s.label)).toEqual([
      '2 regular slices',
      '1 thin slice',
      '1 regular slice',
    ]);
    // One of a measure beats several of another
    expect(typical(withPortion(bread, 26))).toEqual([
      { label: '1 regular slice', grams: 28, typical: true },
    ]);
    // Not changed in place: the export reads the same records
    expect(typical(bread)?.[0].label).toBe('1 serving');
  });

  it('says "typical portion" when no measure is close, or there are none', () => {
    const milk = food({ servings: [{ label: '1 cup', grams: 244 }] });
    expect(typical(withPortion(milk, 183))).toEqual([
      { label: 'typical portion', grams: 183, typical: true },
    ]);
    const cofid = food({ source: 'cofid', externalId: '17-038' });
    expect(withPortion(cofid, 14).servings).toEqual([
      { label: 'typical portion', grams: 14, typical: true },
    ]);
  });

  it("keeps another table's named serving as a choice", () => {
    const tomato = food({
      externalId: 'ndb:11529',
      servings: [{ label: '1 serving', grams: 85, typical: true }],
    });
    expect(withPortion(tomato, 60).servings).toEqual([
      { label: 'typical portion', grams: 60, typical: true },
      { label: '1 serving', grams: 85, typical: false },
    ]);
  });

  it('only multiplies measures that read well', () => {
    expect(multiple('1 egg', 2)).toBe('2 eggs');
    expect(multiple('1 patty, cooked', 2)).toBe('2 patties, cooked');
    expect(multiple('1 sandwich', 3)).toBe('3 sandwiches');
    expect(multiple('1 tbsp', 2)).toBe('2 tbsp');
    expect(multiple('1 cup, sliced', 0.5)).toBe('1/2 cup, sliced');
    expect(multiple('1 fruit (2-1/2" dia)', 0.5)).toBe(
      '1/2 fruit (2-1/2" dia)',
    );
    for (const label of [
      '1 medium',
      '1 serving',
      '1 fl oz',
      '1 slice (yield after cooking)',
      '1 serving 6 fl oz',
      '3 oz',
      '10 chips',
    ]) {
      expect(multiple(label, 2)).toBeNull();
    }
    expect(multiple('1 slice', 0.5)).toBeNull();
    expect(multiple('1 medium', 1)).toBe('1 medium');
  });

  it('drops the survey shorthand from labels', () => {
    const spam = food({ servings: [{ label: '1 slice, NFS', grams: 56 }] });
    expect(withPortion(spam, 112).servings).toEqual([
      { label: '2 slices', grams: 112, typical: true },
      { label: '1 slice', grams: 56, typical: false },
    ]);
  });

  it('changes only the foods it lists', async () => {
    const records = Readable.from([
      food(),
      food({ externalId: 'fndds:1' }),
      food({ source: 'cofid' }),
    ]) as AsyncIterable<FoodRecord>;
    const out: FoodRecord[] = [];
    const portions = { fdc: { 'fndds:51101000': 56 } };
    for await (const r of withPortions(records, portions)) out.push(r);
    expect(out.map((r) => typical(r)?.[0]?.grams)).toEqual([
      56,
      undefined,
      undefined,
    ]);
  });

  it('ships sensible amounts', () => {
    const all = shippedPortions();
    expect(Object.keys(all).sort()).toEqual(
      ['cnf', 'ciqual', 'cofid', 'fdc'].sort(),
    );
    const grams = Object.values(all).flatMap((s) => Object.values(s));
    expect(grams.length).toBeGreaterThan(10_000);
    expect(Math.min(...grams)).toBeGreaterThan(0);
    expect(Math.max(...grams)).toBeLessThanOrEqual(1500);
    // Two slices of white bread, and a beer is one beer: left out
    expect(all.fdc['fndds:51101000']).toBe(56);
    expect(all.fdc['fndds:93101000']).toBeUndefined();
  });
});
