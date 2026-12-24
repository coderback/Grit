/** Wording for how a lift compares with people who compete. */

export type LevelLift = 'squat' | 'bench' | 'deadlift';

export interface LiftLevel {
  lift: LevelLift;
  /** The library's exercises that count as this lift */
  exerciseIds: string[];
  /** The best estimated one-rep max of the last 90 days */
  best: { exerciseId: string; date: string; e1rm: number } | null;
  /** One comparison, or men's and women's when the user hasn't given either */
  levels: { sex: 'M' | 'F'; percentile: number }[];
}

export interface StrengthLevels {
  /** False when GRIT doesn't offer the comparison to this user */
  available: boolean;
  enabled: boolean;
  missing: ('weight' | 'dateOfBirth')[];
  bodyweightKg: number | null;
  age: number | null;
  /** Set when too few people like the user compete to compare with */
  outside: 'bodyweight' | 'age' | null;
  dataDate: string;
  lifts: LiftLevel[];
}

export const LIFT_NAMES: Record<LevelLift, string> = {
  squat: 'Squat',
  bench: 'Bench press',
  deadlift: 'Deadlift',
};

// The ends of the scale the backend sends: "this or less" and "this or more"
const LOWEST = 5;
const HIGHEST = 99;

/**
 * "Stronger than about 62% of men who compete". At the bottom of the scale
 * there's no number: it would be a guess, and only put people off.
 */
export function levelText({ sex, percentile }: { sex: 'M' | 'F'; percentile: number }) {
  const who = sex === 'M' ? 'men who compete' : 'women who compete';
  if (percentile <= LOWEST) return `Below most ${who}, for now`;
  if (percentile >= HIGHEST) return `In the top 1% of ${who}`;
  return `Stronger than about ${percentile}% of ${who}`;
}

/** Why there's nothing to compare yet, or null when there is. */
export function whyNoLevels(d: Pick<StrengthLevels, 'missing' | 'outside'>) {
  if (d.missing.length) {
    const what = d.missing.map((m) => (m === 'weight' ? 'your weight' : 'your date of birth')).join(' and ');
    return `Add ${what} to see your levels.`;
  }
  if (d.outside) return `Too few people of your ${d.outside === 'age' ? 'age' : 'bodyweight'} compete for a fair comparison.`;
  return null;
}
