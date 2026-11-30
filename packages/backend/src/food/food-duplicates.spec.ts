import { duplicateVerdict, keeperOf } from './food-duplicates.service';

const product = (over: Record<string, unknown> = {}) => ({
  id: 'a',
  name: 'Crunchy Peanut Butter',
  brand: 'Whole Earth',
  kcal: 619,
  p: 25,
  c: 11,
  f: 51,
  ...over,
});
const other = (over: Record<string, unknown> = {}) => ({
  ...product({ id: 'b' }),
  nameSim: 1,
  ...over,
});

describe('duplicateVerdict', () => {
  it('merges the same brand and name with nearly the same values', () => {
    const v = duplicateVerdict(product(), other({ kcal: 615, f: 50.6 }));
    expect(v?.action).toBe('merge');
    expect(v?.score).toBeGreaterThan(0.9);
  });

  it('queues a likely match for review', () => {
    const v = duplicateVerdict(
      product(),
      other({ name: 'Peanut Butter Crunchy', nameSim: 0.8, kcal: 600 }),
    );
    expect(v?.action).toBe('review');
  });

  it('keeps different brands, different values and missing values apart', () => {
    expect(duplicateVerdict(product(), other({ brand: 'Sun-Pat' }))).toBeNull();
    // Smooth vs a light version: too far apart to be one label
    expect(duplicateVerdict(product(), other({ kcal: 450, f: 35 }))).toBeNull();
    expect(duplicateVerdict(product(), other({ kcal: null }))).toBeNull();
    // Names too different to queue
    expect(
      duplicateVerdict(
        product(),
        other({ name: 'Peanut Butter Cookies', nameSim: 0.3 }),
      ),
    ).toBeNull();
  });

  it('never merges without a brand on both, only queues', () => {
    const v = duplicateVerdict(product({ brand: null }), other());
    expect(v?.action).toBe('review');
  });
});

describe('keeperOf', () => {
  const food = (over: Record<string, unknown>) => ({
    id: 'x',
    source: 'off',
    kind: 'branded',
    verified: false,
    quality: 0.5,
    popularity: 0,
    ...over,
  });

  it('keeps the better source, then the verified one, then quality', () => {
    const user = food({ id: 'user_1', source: 'user' });
    const off = food({ id: 'off_1' });
    const fdc = food({ id: 'fdc_1', source: 'fdc', quality: 0.8 });
    expect(keeperOf(user, off)[0].id).toBe('off_1');
    expect(keeperOf(off, fdc)[0].id).toBe('fdc_1');
    expect(keeperOf(off, food({ id: 'off_2', verified: true }))[0].id).toBe(
      'off_2',
    );
    expect(keeperOf(off, food({ id: 'off_0', quality: 0.7 }))[0].id).toBe(
      'off_0',
    );
    // A tie keeps the first id, whichever order they come in
    expect(keeperOf(off, food({ id: 'off_0' }))[0].id).toBe('off_0');
    expect(keeperOf(food({ id: 'off_0' }), off)[0].id).toBe('off_0');
  });
});
