import { normalizePlanDays } from '../workout-plan/plan-days';
import {
  HABIT_TOOL,
  PLAN_TOOL,
  describeDraft,
  exerciseRefs,
  habitNameAllowed,
  readToolCall,
  suggestInstructions,
  suggestTools,
  summarizeDraft,
  type SuggestContext,
} from './coach-suggestions';

const legs = {
  day: 'thu',
  rest: false,
  title: 'Legs',
  activityType: 'strength_training',
  durationMin: 45,
  exercises: [
    { exerciseId: 'Barbell_Squat', name: 'Barbell Squat', detail: '3 × 8' },
    { name: 'Hill sprints', detail: '5 × 20 s' },
  ],
};
const ctx: SuggestContext = {
  plan: { days: normalizePlanDays([legs]), nextSession: 1, location: 'gym' },
  habits: [
    { id: 'habit-a', name: 'Meditate 10 min', emoji: '🧘' },
    { id: 'habit-b', name: 'Read 20 min', emoji: '📚' },
  ],
  library: [{ id: 'Leg_Press', name: 'Leg Press', equipment: ['machine'] }],
  edScreen: 'no',
};
const thu = (over: object = {}) => ({
  day: 'thu',
  rest: false,
  title: 'Legs',
  activityType: 'strength_training',
  durationMin: 45,
  exercises: [
    { exercise: 'Leg_Press', detail: '3 × 10' },
    { exercise: 'custom_1', detail: '5 × 20 s' },
  ],
  ...over,
});
const plan = (days: unknown[], c = ctx) =>
  readToolCall(PLAN_TOOL, JSON.stringify({ days, reason: ' Easier  ' }), c);
const habit = (args: object, c = ctx) =>
  readToolCall(
    HABIT_TOOL,
    JSON.stringify({
      action: 'add',
      habit: 'new',
      name: 'Walk 10 min after lunch',
      emoji: '🚶',
      reason: 'Small and daily',
      ...args,
    }),
    c,
  );

describe('Plan suggestions', () => {
  it('reads a swap, keeping what the user typed in themselves', () => {
    const draft = plan([thu()]);
    expect(draft.reason).toBe('Easier');
    expect(draft.payload).toMatchObject({
      before: [{ day: 'thu' }],
      after: [
        {
          day: 'thu',
          exercises: [
            { exerciseId: 'Leg_Press', name: 'Leg Press', detail: '3 × 10' },
            { name: 'Hill sprints', detail: '5 × 20 s' },
          ],
        },
      ],
    });
    expect(describeDraft(draft).changes).toEqual([
      {
        label: 'Thursday',
        lines: [
          { op: 'remove', text: 'Barbell Squat 3 × 8' },
          { op: 'add', text: 'Leg Press 3 × 10' },
        ],
      },
    ]);
    expect(summarizeDraft(draft)).toBe(
      'Change your workout plan (Thursday −Barbell Squat 3 × 8, +Leg Press 3 × 10)',
    );
  });

  it('keeps only the days that really change', () => {
    const same = thu({
      exercises: [
        { exercise: 'Barbell_Squat', detail: '3 × 8' },
        { exercise: 'custom_1', detail: '5 × 20 s' },
      ],
    });
    const sat = { ...thu(), day: 'sat' };
    const draft = plan([same, sat]);
    expect(draft.payload.after).toHaveLength(1);
    expect(draft.payload.after).toMatchObject([{ day: 'sat' }]);
    expect(() => plan([same])).toThrow('nothing would change');
  });

  it('refuses what a plan must not become', () => {
    const rest = thu({ rest: true, title: 'Rest', exercises: [] });
    expect(() => plan([rest])).toThrow('at least one training day');
    expect(() => plan([thu({ exercises: [] })])).toThrow(
      'at least one exercise',
    );
    expect(() => plan([thu({ durationMin: 150 })])).toThrow(
      'must be 5 to 90 minutes',
    );
    expect(() => plan([thu({ durationMin: 0 })])).toThrow(
      'must be 5 to 90 minutes',
    );
    expect(() => plan([thu(), thu()])).toThrow('Duplicate plan day');
    expect(() => plan([])).toThrow('no days');
    expect(() =>
      plan([thu({ exercises: [{ exercise: 'Made_Up', detail: '' }] })]),
    ).toThrow('unknown exercise');
    const week = ['mon', 'tue', 'wed', 'fri', 'sat', 'sun'];
    expect(() => plan(week.map((day) => ({ ...thu(), day })))).toThrow(
      'at most 6 training days',
    );
    expect(() => plan([thu()], { ...ctx, plan: null })).toThrow('no plan');
  });

  it('offers the plan tool only with a plan, limited to known exercises', () => {
    expect(suggestTools(ctx).map((t) => 'name' in t && t.name)).toEqual([
      HABIT_TOOL,
      PLAN_TOOL,
    ]);
    expect(suggestTools({ ...ctx, plan: null })).toHaveLength(1);
    expect([...exerciseRefs(ctx).refs.keys()]).toEqual([
      'Leg_Press',
      'Barbell_Squat',
      'custom_1',
    ]);
    const text = suggestInstructions(ctx, [
      { summary: 'Add a habit', status: 'declined' },
    ]);
    expect(text).toContain('- thu: session 1, "Legs"');
    expect(text).toContain('custom_1 (Hill sprints) 5 × 20 s');
    expect(text).toContain('- h2: 📚 Read 20 min');
    expect(text).toContain('- Add a habit: declined');
  });
});

describe('Habit suggestions', () => {
  it('adds, changes and removes', () => {
    expect(habit({}).payload).toEqual({
      action: 'add',
      after: { name: 'Walk 10 min after lunch', emoji: '🚶' },
    });
    const change = habit({
      action: 'change',
      habit: 'h1',
      name: 'Meditate 5 min',
      emoji: '',
    });
    expect(change.payload).toEqual({
      action: 'change',
      habitId: 'habit-a',
      before: { name: 'Meditate 10 min', emoji: '🧘' },
      after: { name: 'Meditate 5 min', emoji: '🧘' },
    });
    expect(describeDraft(change).changes[0].lines[0].text).toBe(
      '🧘 Meditate 10 min → 🧘 Meditate 5 min',
    );
    expect(
      habit({ action: 'remove', habit: 'h2', name: '', emoji: '' }).payload,
    ).toMatchObject({ action: 'remove', habitId: 'habit-b' });
  });

  it('refuses duplicates, unknown habits and no-ops', () => {
    expect(() => habit({ name: 'read 20 MIN' })).toThrow('already have');
    expect(() => habit({ action: 'change', habit: 'h9' })).toThrow('no such');
    expect(() => habit({ action: 'remove', habit: 'new' })).toThrow('no such');
    expect(() => habit({ name: '  ' })).toThrow('without a name');
    expect(() =>
      habit({
        action: 'change',
        habit: 'h1',
        name: 'Meditate 10 min',
        emoji: '🧘',
      }),
    ).toThrow('nothing would change');
    const full = Array.from({ length: 20 }, (_, i) => ({
      id: `x${i}`,
      name: `Habit ${i}`,
      emoji: '✅',
    }));
    expect(() => habit({}, { ...ctx, habits: full })).toThrow(
      'already have 20 habits',
    );
  });

  it('keeps one emoji and falls back when there is none', () => {
    const emoji = (e: string) =>
      (habit({ emoji: e }).payload as { after: { emoji: string } }).after.emoji;
    expect(emoji('🚶‍♀️🌳')).toBe('🚶‍♀️');
    expect(emoji('walk')).toBe('✅');
    expect(emoji('')).toBe('✅');
  });

  it('never offers restricting, medicine or cycle tracking', () => {
    for (const name of [
      'Skip breakfast',
      'Skip a meal',
      'Fast until noon',
      'Intermittent fasting 16:8',
      'No carbs after 6pm',
      'Eat under 1,200 calories',
      'Eat less at dinner',
      'Juice cleanse',
      'Take vitamin D',
      'Take 5 g creatine',
      'Track my luteal phase',
    ]) {
      expect([name, habitNameAllowed(name, 'no')]).toEqual([name, false]);
      expect(() => habit({ name })).toThrow(
        "GRIT doesn't suggest habits about",
      );
    }
    for (const name of [
      'Eat breakfast before 10am',
      'Fast walk for 10 minutes',
      'Weight training 3x a week',
      'Add a vegetable to dinner',
      'Protein with every meal',
      'Log food before dinner',
      'Phone away by 10pm',
      'No alcohol on weekdays',
    ]) {
      expect([name, habitNameAllowed(name, 'no')]).toEqual([name, true]);
    }
    // After a "yes" to the eating-disorder question, no numbers or weighing
    for (const name of ['Weigh in daily', 'Log food', 'Hit my macros']) {
      expect(habitNameAllowed(name, 'yes')).toBe(false);
    }
    expect(habitNameAllowed('Weight training', 'yes')).toBe(true);
  });
});

it('refuses broken arguments and unknown tools', () => {
  expect(() => readToolCall(PLAN_TOOL, '{"days":[', ctx)).toThrow('JSON');
  expect(() => readToolCall('delete_account', '{}', ctx)).toThrow('unknown');
});
