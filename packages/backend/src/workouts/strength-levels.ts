/**
 * How a lift compares with people who compete, by sex, bodyweight and age.
 *
 * The numbers come from OpenPowerlifting's public-domain meet results, fitted
 * by `ml/strength`; its accuracy report is `ml/reports/strength-levels.md`.
 * `strength-levels.cases.json` holds answers from the Python side, so the
 * tests catch the two drifting apart.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

export const LEVEL_LIFTS = ['squat', 'bench', 'deadlift'] as const;
export type LevelLift = (typeof LEVEL_LIFTS)[number];
export type LifterSex = 'M' | 'F';

/** The library's exercises that match each competition lift. */
export const LIFT_EXERCISES: Record<LevelLift, string[]> = {
  squat: ['Barbell_Squat', 'Barbell_Full_Squat', 'Wide_Stance_Barbell_Squat'],
  bench: [
    'Barbell_Bench_Press_-_Medium_Grip',
    'Bench_Press_-_Powerlifting',
    'Wide-Grip_Barbell_Bench_Press',
  ],
  deadlift: ['Barbell_Deadlift', 'Sumo_Deadlift'],
};

interface StrengthModel {
  released: string;
  levels: number[];
  ages: [number, number];
  sexes: Record<
    LifterSex,
    {
      bodyweights: [number, number];
      bodyweightKnots: number[];
      ageKnots: number[];
      // For log(kg): lifts[lift][level][term]
      lifts: Record<LevelLift, number[][]>;
    }
  >;
}

const MODEL_FILE = join(__dirname, '../../data/strength-levels.json');
let model: StrengthModel | null = null;

export function strengthModel(): StrengthModel {
  model ??= JSON.parse(readFileSync(MODEL_FILE, 'utf8')) as StrengthModel;
  return model;
}

/** The cubic B-spline basis at x (Cox–de Boor); x is held within the knots. */
function bspline(x: number, knots: number[]): number[] {
  const degree = 3;
  const first = knots[0];
  const last = knots[knots.length - 1];
  const t = [
    ...Array<number>(degree).fill(first),
    ...knots,
    ...Array<number>(degree).fill(last),
  ];
  const at = Math.min(Math.max(x, first), last);
  // The span holding x; the last one includes its right end
  let span = degree;
  while (span < t.length - degree - 2 && at >= t[span + 1]) span++;
  let b: number[] = t.slice(1).map((_, i) => (i === span ? 1 : 0));
  for (let d = 1; d <= degree; d++) {
    b = b.slice(1).map((_, i) => {
      const left = t[i + d] - t[i];
      const right = t[i + d + 1] - t[i + 1];
      return (
        (left > 0 ? ((at - t[i]) / left) * b[i] : 0) +
        (right > 0 ? ((t[i + d + 1] - at) / right) * b[i + 1] : 0)
      );
    });
  }
  return b;
}

/** Where x sits between the outer knots, from -1 to 1. */
function centred(x: number, knots: number[]) {
  const lo = knots[0];
  const hi = knots[knots.length - 1];
  return (Math.min(Math.max(x, lo), hi) - (lo + hi) / 2) / ((hi - lo) / 2);
}

/** Which of these is outside what the data covers, if either is. */
export function outsideRange(
  sex: LifterSex,
  bodyweightKg: number,
  age: number,
): 'bodyweight' | 'age' | null {
  const m = strengthModel();
  const [lo, hi] = m.sexes[sex].bodyweights;
  if (bodyweightKg < lo || bodyweightKg > hi) return 'bodyweight';
  if (age < m.ages[0] || age > m.ages[1]) return 'age';
  return null;
}

/** The kg lifted at each of the model's levels, for someone like this. */
export function liftsAtLevels(
  sex: LifterSex,
  lift: LevelLift,
  bodyweightKg: number,
  age: number,
): number[] {
  const { bodyweightKnots, ageKnots, lifts } = strengthModel().sexes[sex];
  const knots = bodyweightKnots.map(Math.log);
  const weight = Math.log(bodyweightKg);
  const terms = [
    ...bspline(weight, knots),
    // Both curves sum to one, so the model leaves out the first age term
    ...bspline(age, ageKnots).slice(1),
    centred(weight, knots) * centred(age, ageKnots),
  ];
  return lifts[lift].map((c) =>
    Math.exp(c.reduce((sum, x, i) => sum + x * terms[i], 0)),
  );
}

/**
 * The share of lifters below this lift, in percent. Runs from the model's
 * lowest level (5, meaning 5 or less) to its highest (99, meaning 99 or more).
 */
export function strengthPercentile(
  sex: LifterSex,
  lift: LevelLift,
  bodyweightKg: number,
  age: number,
  kg: number,
): number {
  const { levels } = strengthModel();
  const at = liftsAtLevels(sex, lift, bodyweightKg, age);
  const above = at.findIndex((x) => x > kg);
  if (above === 0) return levels[0];
  if (above < 0) return levels[levels.length - 1];
  const share = (kg - at[above - 1]) / (at[above] - at[above - 1]);
  return levels[above - 1] + share * (levels[above] - levels[above - 1]);
}
