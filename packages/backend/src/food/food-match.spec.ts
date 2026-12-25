import { readFileSync } from 'fs';
import { join } from 'path';
import { csvRows } from '../test-utils/csv';
import {
  contentGap,
  foodFit,
  foodQuery,
  nameParts,
  singular,
  type MatchFood,
} from './food-match';
import { otherNamesOf } from './synonyms';

const fit = (typed: string, name: string, food: Partial<MatchFood> = {}) =>
  foodFit(foodQuery(typed), { name, ...food });
/** The names in the order the matcher puts them for what was typed. */
const order = (typed: string, ...names: string[]) =>
  [...names].sort((a, b) => fit(typed, b).score - fit(typed, a).score);

describe('reading food names', () => {
  it('takes plurals as one word', () => {
    expect(['tomatoes', 'berries', 'peaches', 'leaves'].map(singular)).toEqual([
      'tomato',
      'berry',
      'peach',
      'leaf',
    ]);
    expect(['hummus', 'swiss', 'peas'].map(singular)).toEqual([
      'hummus',
      'swiss',
      'pea',
    ]);
  });

  it('splits what a food is from what describes it', () => {
    expect(nameParts('Bread, white, sliced')).toMatchObject({
      head: ['bread'],
      rest: ['white', 'sliced'],
    });
    expect(nameParts("WENDY'S, french fries")).toMatchObject({
      head: ['french', 'fry'],
      brand: true,
    });
    // The shelf nobody asked for is passed over
    expect(
      nameParts('Cheese, mozzarella', new Set(['mozzarella'])).head,
    ).toEqual(['mozzarella']);
  });
});

describe('fitting a food to what was typed', () => {
  it('puts the food itself before foods named after it', () => {
    expect(order('steak', 'Steak sauce', 'Beef, steak, NFS').at(0)).toBe(
      'Beef, steak, NFS',
    );
    expect(
      order(
        'mozzarella',
        'Mozzarella sticks, breaded',
        'Cheese, Mozzarella',
      )[0],
    ).toBe('Cheese, Mozzarella');
    expect(order('milk chocolate', 'Chocolate milk', 'Milk chocolate')[0]).toBe(
      'Milk chocolate',
    );
    expect(order('apple pie', 'Apple pie filling', 'Pie, apple')[0]).toBe(
      'Pie, apple',
    );
  });

  it('means cooked for foods eaten cooked, unless raw is asked for', () => {
    const rice = ['Rice, white, raw', 'Rice, white, boiled'];
    expect(order('rice', ...rice)[0]).toBe('Rice, white, boiled');
    expect(order('raw rice', ...rice)[0]).toBe('Rice, white, raw');
  });

  it('takes misspellings, joined words and part-typed words', () => {
    expect(fit('avacado', 'Avocado, raw').complete).toBe(true);
    expect(fit('brocolli', 'Broccoli').complete).toBe(true);
    expect(fit('lasanga', 'Lasagna').complete).toBe(true);
    expect(fit('cornflakes', 'Corn flakes').complete).toBe(true);
    expect(fit('chick', 'Chicken').complete).toBe(true);
    // Too short to be sure of
    expect(fit('ham', 'Jam').complete).toBe(false);
  });

  it('counts a brand only when it was asked for', () => {
    const own = { brand: 'Heinz' };
    expect(fit('heinz ketchup', 'Tomato ketchup', own).complete).toBe(true);
    expect(fit('ketchup', 'Tomato ketchup', own).score).toBe(
      fit('ketchup', 'Tomato ketchup').score,
    );
  });

  it('finds a food by its other names, a little behind its own', () => {
    const names = ['Moin moin'];
    expect(fit('moin moin', 'Moi moi', { names }).complete).toBe(true);
    expect(fit('moin moin', 'Moi moi', { names }).score).toBeLessThan(
      fit('moin moin', 'Moin moin').score,
    );
  });

  it('measures how far the contents are from a reading', () => {
    const boiled = { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 };
    const dry = { kcal: 365, protein: 7, carbs: 80, fat: 0.7 };
    expect(contentGap(boiled, boiled)).toBe(0);
    expect(contentGap(boiled, dry)).toBeGreaterThan(1.5);
    const rice = { name: 'Rice', per100: dry };
    expect(foodFit(foodQuery('rice'), rice).gap).toBe(0);
    expect(foodFit(foodQuery('rice'), rice, boiled).gap).toBeGreaterThan(1.5);
  });
});

describe('names that differ between countries', () => {
  it('reads "chips" as fries in the UK, not in the US', () => {
    expect(otherNamesOf('chips', 'gb')).toEqual(['french fries']);
    expect(otherNamesOf('chips', 'us')).toEqual([]);
  });

  it('keeps the rest of what was typed', () => {
    expect(otherNamesOf('turkey mince', 'gb')).toEqual(['ground turkey']);
    expect(otherNamesOf('grilled fish fingers')).toEqual([
      'grilled fish sticks',
    ]);
  });
});

/**
 * The graded test phrases (see ml/reports/name-matcher.md), ordering each
 * one's graded foods by name alone. The full test needs every food table:
 * scripts/name-matcher.ts.
 */
describe('graded food names', () => {
  it('puts a right food first for most of the test phrases', () => {
    const file = join(__dirname, '../../../../ml/samples/food-names.csv');
    const byPhrase = new Map<string, { name: string; grade: string }[]>();
    for (const [set, phrase, country, food, name, grade] of csvRows(
      readFileSync(file, 'utf8'),
    ).slice(1)) {
      if (set !== 'test' || !food) continue;
      const key = `${phrase}|${country}`;
      byPhrase.set(key, [...(byPhrase.get(key) ?? []), { name, grade }]);
    }
    let first = 0;
    let of = 0;
    for (const [key, foods] of byPhrase) {
      if (!foods.some((f) => f.grade === 'right')) continue;
      const [phrase, country] = key.split('|');
      const queries = [phrase, ...otherNamesOf(phrase, country)].map((t) =>
        foodQuery(t),
      );
      const score = (name: string) =>
        Math.max(...queries.map((q) => foodFit(q, { name }).score));
      const best = foods
        // Wrong foods first, so a tie doesn't count as right
        .sort((a, b) => b.grade.localeCompare(a.grade))
        .map((f) => ({ ...f, score: score(f.name) }))
        .reduce((a, b) => (b.score > a.score ? b : a));
      of++;
      if (best.grade === 'right') first++;
    }
    expect(of).toBe(452);

    expect(first / of).toBeGreaterThan(0.75);
  });
});
