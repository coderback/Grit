import { describePlanChange, nextSessionAfter } from './plan-changes';
import { normalizePlanDays, type PlanDay } from './plan-days';

const day = (
  d: string,
  title: string,
  exercises: [string, string][] = [['Bench', '3 × 8']],
) => ({
  day: d,
  rest: false,
  title,
  activityType: 'strength_training',
  durationMin: 45,
  exercises: exercises.map(([name, detail]) => ({
    exerciseId: name.replace(/ /g, '_'),
    name,
    detail,
  })),
});
const push = day('mon', 'Push');
const pull = day('wed', 'Pull', [['Row', '3 × 8']]);
const legs = day('fri', 'Legs', [
  ['Squat', '3 × 8'],
  ['Lunge', '3 × 10'],
  ['Calf Raise', '3 × 15'],
]);
const plan = normalizePlanDays([push, pull, legs]);
const next = (after: unknown[], n: number) =>
  nextSessionAfter(plan, normalizePlanDays(after), n);

describe('nextSessionAfter', () => {
  it('stays on the same session when nothing moves', () => {
    expect([1, 2, 3].map((n) => next([push, pull, legs], n))).toEqual([
      1, 2, 3,
    ]);
    // Editing the day that's next keeps it next
    expect(next([push, { ...pull, durationMin: 30 }, legs], 2)).toBe(2);
  });

  it("doesn't skip a session when an earlier day becomes rest", () => {
    // Pull was next (2 of 3); with Monday gone it's session 1
    expect(next([pull, legs], 2)).toBe(1);
    expect(next([pull, legs], 3)).toBe(2);
  });

  it('follows a workout that moves', () => {
    // Pull to Saturday: sessions are now Push, Legs, Pull
    expect(next([push, legs, { ...pull, day: 'sat' }], 2)).toBe(3);
    // Push and Pull swap days: Pull is still next
    expect(
      next([{ ...pull, day: 'mon' }, { ...push, day: 'wed' }, legs], 2),
    ).toBe(1);
  });

  it('goes on to the one after when the next session is removed', () => {
    expect(next([push, legs], 2)).toBe(2);
    // Nothing later in the week: start again
    expect(next([push, pull], 3)).toBe(1);
  });

  it('copes with a session number past the end', () => {
    expect(next([push, pull, legs], 9)).toBe(3);
    expect(nextSessionAfter(normalizePlanDays([]), plan, 4)).toBe(1);
  });

  it("isn't thrown by two days with the same workout", () => {
    const twice = normalizePlanDays([push, { ...push, day: 'thu' }, legs]);
    // Thursday's copy was next and becomes rest: Legs, not Monday's again
    expect(nextSessionAfter(twice, normalizePlanDays([push, legs]), 2)).toBe(2);
  });
});

describe('describePlanChange', () => {
  const change = (after: unknown[]) =>
    describePlanChange(plan, normalizePlanDays(after));

  it('says nothing when nothing changes', () => {
    expect(change([push, pull, legs])).toEqual([]);
  });

  it('lists swapped, changed and removed exercises', () => {
    const after = day('fri', 'Legs', [
      ['Leg Press', '3 × 10'],
      ['Lunge', '2 × 10'],
    ]);
    expect(change([push, pull, after])).toEqual([
      {
        label: 'Friday',
        lines: [
          { op: 'remove', text: 'Squat 3 × 8' },
          { op: 'remove', text: 'Calf Raise 3 × 15' },
          { op: 'add', text: 'Leg Press 3 × 10' },
          { op: 'change', text: 'Lunge: 3 × 10 → 2 × 10' },
        ],
      },
    ]);
  });

  it('describes a moved workout', () => {
    expect(change([push, { ...pull, day: 'thu' }, legs])).toEqual([
      { label: 'Wednesday', lines: [{ op: 'change', text: 'Pull → Rest' }] },
      {
        label: 'Thursday',
        lines: [
          { op: 'change', text: 'Rest → Pull, 45 min' },
          { op: 'add', text: 'Row 3 × 8' },
        ],
      },
    ]);
  });

  it('describes length, type, title and order', () => {
    const swapped = {
      ...legs,
      title: 'Lower body',
      activityType: 'hiit',
      durationMin: 30,
      exercises: [legs.exercises[1], legs.exercises[0], legs.exercises[2]],
    };
    const [friday] = change([push, pull, swapped]);
    expect(friday.lines.map((l) => l.text)).toEqual([
      'Legs → Lower body',
      'Type: strength training → hiit',
      '45 min → 30 min',
      'Exercises in a new order',
    ]);
  });

  it('is not confused by the key order of stored JSON', () => {
    const stored = plan.map(
      (d) =>
        Object.fromEntries(Object.entries(d).reverse()) as unknown as PlanDay,
    );
    expect(describePlanChange(plan, stored)).toEqual([]);
  });
});
