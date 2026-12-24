import { readFileSync } from 'fs';
import { join } from 'path';
import {
  LEVEL_LIFTS,
  LIFT_EXERCISES,
  liftsAtLevels,
  outsideRange,
  strengthModel,
  strengthPercentile,
  type LevelLift,
  type LifterSex,
} from './strength-levels';

const cases = JSON.parse(
  readFileSync(join(__dirname, 'strength-levels.cases.json'), 'utf8'),
) as {
  sex: LifterSex;
  lift: LevelLift;
  bodyweightKg: number;
  age: number;
  kg: number;
  percentile: number;
}[];

describe('strength levels', () => {
  it('agrees with the Python model it was exported from', () => {
    expect(cases.length).toBeGreaterThan(40);
    for (const c of cases) {
      const p = strengthPercentile(c.sex, c.lift, c.bodyweightKg, c.age, c.kg);
      expect(Math.abs(p - c.percentile)).toBeLessThan(0.02);
    }
  });

  it('always rises with the weight lifted, corners included', () => {
    for (const sex of ['M', 'F'] as const) {
      const [lo, hi] = strengthModel().sexes[sex].bodyweights;
      for (const lift of LEVEL_LIFTS) {
        for (const bw of [lo, (lo + hi) / 2, hi]) {
          for (const age of [18, 40, 75]) {
            const kg = liftsAtLevels(sex, lift, bw, age);
            kg.slice(1).forEach((x, i) => expect(x).toBeGreaterThan(kg[i]));
          }
        }
      }
    }
  });

  it('stops at the ends of the scale', () => {
    expect(strengthPercentile('M', 'bench', 80, 30, 20)).toBe(5);
    expect(strengthPercentile('M', 'bench', 80, 30, 400)).toBe(99);
  });

  it('ranks the same lift higher for a lighter or older lifter', () => {
    const p = (bw: number, age: number) =>
      strengthPercentile('F', 'squat', bw, age, 110);
    expect(p(60, 30)).toBeGreaterThan(p(90, 30));
    expect(p(75, 60)).toBeGreaterThan(p(75, 30));
  });

  it('says what the data does not cover', () => {
    expect(outsideRange('M', 80, 30)).toBeNull();
    expect(outsideRange('M', 50, 30)).toBe('bodyweight');
    expect(outsideRange('F', 140, 30)).toBe('bodyweight');
    expect(outsideRange('F', 60, 80)).toBe('age');
  });

  it('only uses exercises that are in the library, with a barbell', () => {
    const library = JSON.parse(
      readFileSync(join(__dirname, '../../data/exercises.json'), 'utf8'),
    ) as { id: string; equipment: string }[];
    for (const id of Object.values(LIFT_EXERCISES).flat()) {
      expect(library.find((e) => e.id === id)?.equipment).toBe('barbell');
    }
  });
});
