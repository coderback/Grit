import type OpenAI from 'openai';
import { TestDb } from '../test-utils/db';
import { AdaptiveService } from '../progress/adaptive.service';
import { TrendsService } from '../progress/trends.service';
import { ExercisesService } from '../exercises/exercises.service';
import { WorkoutPlanService } from '../workout-plan/workout-plan.service';
import type { WorkoutsService } from '../workouts/workouts.service';
import { AIService } from './ai.service';
import { SuggestionsService, type SuggestionView } from './suggestions.service';

const lift = (day: string, title: string, exerciseId: string) => ({
  day,
  rest: false,
  title,
  activityType: 'strength_training',
  durationMin: 45,
  exercises: [
    { exerciseId, name: exerciseId.replace(/_/g, ' '), detail: '3 × 8' },
  ],
});
type Call = { name: string; arguments: string };
const call = (name: string, args: object): Call => ({
  name,
  arguments: JSON.stringify({ reason: 'Because', ...args }),
});
const addHabit = (name: string) =>
  call('suggest_habit_change', {
    action: 'add',
    habit: 'new',
    name,
    emoji: '🚶',
  });
const swapFriday = call('suggest_plan_change', {
  days: [
    {
      day: 'fri',
      rest: false,
      title: 'Legs',
      activityType: 'strength_training',
      durationMin: 45,
      exercises: [{ exercise: 'Leg_Press', detail: '3 × 10' }],
    },
  ],
});
const restMonday = call('suggest_plan_change', {
  days: [
    {
      day: 'mon',
      rest: true,
      title: 'Rest',
      activityType: 'other',
      durationMin: 0,
      exercises: [],
    },
  ],
});

describe('Coach suggestions (database)', () => {
  const db = new TestDb();
  const exercises = new ExercisesService(db.prisma);
  const suggestions = new SuggestionsService(db.prisma, exercises);
  type Request = {
    instructions: string;
    input: { type?: string; call_id?: string; output?: string }[];
    tools?: { name: string }[];
    stream?: boolean;
  };
  const requests: Request[] = [];

  const coachWith = (client: OpenAI) =>
    new AIService(
      db.prisma,
      client,
      'test',
      new AdaptiveService(db.prisma, new TrendsService(db.prisma)),
      { coachLines: () => Promise.resolve([]) } as unknown as WorkoutsService,
      suggestions,
    );

  /**
   * A coach whose model replies with this text and these tool calls, then
   * with `after` once it's told what came of them (null: that call fails).
   */
  const coach = (
    text: string,
    calls: Call[],
    after: string | null = 'Have a look below.',
  ) =>
    coachWith({
      responses: {
        create: (req: Request) => {
          if (!req.stream) {
            return Promise.resolve({ output_text: '{"add":[],"remove":[]}' });
          }
          requests.push(req);
          const followUp = req.input.some(
            (i) => i.type === 'function_call_output',
          );
          if (followUp && after === null) {
            return Promise.reject(new Error('timed out'));
          }
          return Promise.resolve(
            (async function* () {
              await Promise.resolve();
              const delta = followUp ? after : text;
              if (delta) yield { type: 'response.output_text.delta', delta };
              const made = req.tools && !followUp ? calls : [];
              for (const [i, c] of made.entries()) {
                yield {
                  type: 'response.output_item.done',
                  item: { type: 'function_call', call_id: `c${i}`, ...c },
                };
              }
              yield { type: 'response.completed' };
            })(),
          );
        },
      },
    } as unknown as OpenAI);

  async function ask(
    supabaseId: string,
    calls: Call[],
    {
      text = '',
      after = 'Have a look below.',
      message = 'Can you change it?',
      canSuggest = true,
    }: {
      text?: string;
      after?: string | null;
      message?: string;
      canSuggest?: boolean;
    } = {},
  ) {
    let reply = '';
    let offered: SuggestionView[] = [];
    const types: string[] = [];
    for await (const e of coach(text, calls, after).streamMessage(
      supabaseId,
      message,
      0,
      canSuggest,
    )) {
      types.push(e.type);
      reply += e.text ?? '';
      offered = e.suggestions ?? offered;
    }
    return { reply, offered, types };
  }

  async function userWithPlan() {
    const u = await db.user();
    await db.prisma.workoutPlan.create({
      data: {
        userId: u.id,
        summary: 'Three days',
        daysPerWeek: 3,
        location: 'gym',
        generationDay: '2026-01-01',
        nextSession: 2,
        days: [
          lift('mon', 'Push', 'Barbell_Bench_Press_-_Medium_Grip'),
          lift('wed', 'Pull', 'Bent_Over_Barbell_Row'),
          lift('fri', 'Legs', 'Barbell_Squat'),
        ],
      },
    });
    return u;
  }
  const planOf = (userId: string) =>
    db.prisma.workoutPlan.findUniqueOrThrow({ where: { userId } });

  beforeAll(async () => {
    if (!(await db.prisma.exercise.count())) await exercises.seed();
  }, 60_000);
  afterAll(() => db.cleanup());

  it('offers a plan change, and changes the plan only once accepted', async () => {
    const u = await userWithPlan();
    const before = await planOf(u.id);
    const { offered, types } = await ask(u.supabaseId, [swapFriday]);
    expect(types).toEqual(['delta', 'suggestions', 'done']);
    expect(offered).toMatchObject([
      {
        kind: 'plan',
        action: 'change',
        status: 'open',
        reason: 'Because',
        changes: [
          { label: 'Friday', lines: [{ op: 'remove' }, { op: 'add' }] },
        ],
      },
    ]);
    expect((await planOf(u.id)).days).toEqual(before.days);

    const done = await suggestions.accept(u.supabaseId, offered[0].id);
    expect(done.status).toBe('accepted');
    const after = await planOf(u.id);
    expect(after.nextSession).toBe(2);
    expect(after.days).toHaveLength(7);
    expect((after.days as { exercises: object[] }[])[4].exercises).toEqual([
      { exerciseId: 'Leg_Press', name: 'Leg Press', detail: '3 × 10' },
    ]);

    // The chat history shows it as accepted
    const messages = await coach('', []).getMessages(u.supabaseId);
    expect(messages.map((m) => m.suggestions.map((s) => s.status))).toEqual([
      [],
      ['accepted'],
    ]);
    // and the coach is told, so it doesn't offer it again
    await ask(u.supabaseId, []);
    expect(requests.at(-1)!.instructions).toMatch(
      /Friday −Barbell Squat .*: accepted/,
    );
  });

  it('keeps the session that was next when a day is dropped', async () => {
    const u = await userWithPlan();
    const { offered } = await ask(u.supabaseId, [restMonday]);
    await suggestions.accept(u.supabaseId, offered[0].id);
    // Pull was session 2 of 3 and is now 1 of 2
    expect(await planOf(u.id)).toMatchObject({
      daysPerWeek: 2,
      nextSession: 1,
    });
  });

  it('applies once when tapped twice, together or later', async () => {
    const u = await db.user();
    const { offered } = await ask(u.supabaseId, [addHabit('Walk after lunch')]);
    const id = offered[0].id;
    const both = await Promise.all([
      suggestions.accept(u.supabaseId, id),
      suggestions.accept(u.supabaseId, id),
    ]);
    expect(both.map((b) => b.status)).toEqual(['accepted', 'accepted']);
    await suggestions.accept(u.supabaseId, id);
    const habits = await db.prisma.habit.findMany({ where: { userId: u.id } });
    expect(habits.map((h) => [h.name, h.emoji])).toEqual([
      ['Walk after lunch', '🚶'],
    ]);
  });

  it('changes and removes habits, keeping their history', async () => {
    const u = await db.user();
    const habit = await db.prisma.habit.create({
      data: { userId: u.id, name: 'Meditate 10 min', emoji: '🧘' },
    });
    await db.prisma.habitLog.create({
      data: { userId: u.id, habitId: habit.id },
    });
    const edit = (args: object) =>
      call('suggest_habit_change', { habit: 'h1', emoji: '🧘', ...args });
    const easier = await ask(u.supabaseId, [
      edit({ action: 'change', name: 'Meditate 5 min' }),
    ]);
    await suggestions.accept(u.supabaseId, easier.offered[0].id);
    const gone = await ask(u.supabaseId, [
      edit({ action: 'remove', name: '' }),
    ]);
    expect(gone.offered[0].changes[0].lines).toEqual([
      { op: 'remove', text: '🧘 Meditate 5 min' },
    ]);
    await suggestions.accept(u.supabaseId, gone.offered[0].id);
    const row = await db.prisma.habit.findUniqueOrThrow({
      where: { id: habit.id },
      include: { logs: true },
    });
    expect([row.name, row.isActive, row.logs.length]).toEqual([
      'Meditate 5 min',
      false,
      1,
    ]);
  });

  it('refuses a suggestion the plan has moved on from', async () => {
    const u = await userWithPlan();
    const { offered } = await ask(u.supabaseId, [swapFriday]);
    const plans = new WorkoutPlanService(
      db.prisma,
      {} as OpenAI,
      'test',
      exercises,
    );
    await plans.updateDay(u.supabaseId, 'fri', {
      rest: true,
      title: 'Rest',
      activityType: 'other',
      durationMin: 0,
      exercises: [],
    });
    const [, reply] = await coach('', []).getMessages(u.supabaseId);
    expect(reply.suggestions[0].status).toBe('outdated');
    await expect(
      suggestions.accept(u.supabaseId, offered[0].id),
    ).rejects.toThrow('Your plan has changed');
    // Still there to be declined
    const no = await suggestions.dismiss(u.supabaseId, offered[0].id);
    expect(no.status).toBe('dismissed');
    await expect(
      suggestions.accept(u.supabaseId, offered[0].id),
    ).rejects.toThrow('no longer open');
  });

  it('replaces an open plan suggestion with a newer one', async () => {
    const u = await userWithPlan();
    const first = await ask(u.supabaseId, [swapFriday, addHabit('Stretch')]);
    const second = await ask(u.supabaseId, [restMonday]);
    const [, a, , b] = await coach('', []).getMessages(u.supabaseId);
    expect(a.suggestions.map((s) => s.status)).toEqual(['replaced', 'open']);
    expect(b.suggestions.map((s) => s.status)).toEqual(['open']);
    await expect(
      suggestions.accept(u.supabaseId, first.offered[0].id),
    ).rejects.toThrow('no longer open');
    expect(second.offered).toHaveLength(1);
  });

  it("belongs to its user: others can't see, accept or decline it", async () => {
    const u = await db.user();
    const other = await db.user();
    const { offered } = await ask(u.supabaseId, [addHabit('Stretch')]);
    for (const act of ['accept', 'dismiss'] as const) {
      await expect(
        suggestions[act](other.supabaseId, offered[0].id),
      ).rejects.toThrow('Suggestion not found');
    }
  });

  it('tells the model what came of its suggestions, for its reply', async () => {
    const u = await db.user();
    const good = await ask(u.supabaseId, [addHabit('Stretch')]);
    expect(good.reply).toBe('Have a look below.');
    const followUp = requests.at(-1)!;
    expect(followUp.input.slice(-2)).toMatchObject([
      { type: 'function_call', call_id: 'c0' },
      { type: 'function_call_output', call_id: 'c0' },
    ]);
    expect(followUp.input.at(-1)!.output).toContain('under your reply');

    const bad = await ask(u.supabaseId, [addHabit('Skip breakfast')], {
      text: 'Here you go.',
      after: 'Eating early helps you train.',
    });
    expect(bad.offered).toEqual([]);
    expect(bad.reply).toBe('Here you go.\n\nEating early helps you train.');
    expect(requests.at(-1)!.input.at(-1)!.output).toContain('Not offered');

    // A reply that came with the card needs no second one
    const asked = requests.length;
    const both = await ask(u.supabaseId, [addHabit('Read')], { text: 'Sure.' });
    expect([both.reply, both.offered.length]).toEqual(['Sure.', 1]);
    expect(requests).toHaveLength(asked + 1);
  });

  it('lets the model add a change it missed, up to a limit', async () => {
    const u = await db.user();
    /** Calls a tool this many times, one per round, then replies. */
    const oneByOne = async (names: string[]) => {
      let round = 0;
      const client = {
        responses: {
          create: () => {
            const name = names[round++];
            return Promise.resolve(
              (async function* () {
                await Promise.resolve();
                yield name
                  ? {
                      type: 'response.output_item.done',
                      item: {
                        type: 'function_call',
                        call_id: name,
                        ...addHabit(name),
                      },
                    }
                  : { type: 'response.output_text.delta', delta: 'Both.' };
                yield { type: 'response.completed' };
              })(),
            );
          },
        },
      } as unknown as OpenAI;
      const events = [];
      for await (const e of coachWith(client).streamMessage(
        u.supabaseId,
        'Two please',
        0,
        true,
      )) {
        events.push(e);
      }
      return { round, events };
    };

    const two = await oneByOne(['Walk', 'Read']);
    expect(two.round).toBe(3);
    expect(two.events.map((e) => e.type)).toEqual([
      'delta',
      'suggestions',
      'done',
    ]);
    expect(two.events[0].text).toBe('Both.');
    expect(two.events[1].suggestions).toHaveLength(2);

    // One that never stops calling still ends, with a reply and three cards
    const many = await oneByOne(['Nap', 'Sing', 'Draw', 'Knit', 'Bake', 'Row']);
    expect(many.round).toBe(4);
    expect(many.events[0].text).toContain("Here's a change you could make");
    expect(many.events[1].suggestions).toHaveLength(3);
  });

  it('still answers if that second reply fails', async () => {
    const u = await db.user();
    const good = await ask(u.supabaseId, [addHabit('Stretch')], {
      after: null,
    });
    expect(good.offered).toHaveLength(1);
    expect(good.reply).toBe(
      "Here's a change you could make. Nothing changes until you accept it.",
    );
    const bad = await ask(u.supabaseId, [addHabit('Skip lunch')], {
      after: null,
    });
    expect(bad.reply).toContain("couldn't turn that into a change");
    expect(bad.types.at(-1)).toBe('done');
  });

  it('offers at most three, and not the same one twice', async () => {
    const u = await db.user();
    const many = await ask(
      u.supabaseId,
      ['Walk', 'walk', 'Read', 'Journal', 'Nap'].map(addHabit),
    );
    expect(many.offered.map((s) => s.changes[0].lines[0].text)).toEqual([
      '🚶 Walk',
      '🚶 Read',
      '🚶 Journal',
    ]);
  });

  it('gives no tools to app versions without cards', async () => {
    const u = await userWithPlan();
    const old = await ask(u.supabaseId, [swapFriday], {
      text: 'Sure.',
      canSuggest: false,
    });
    expect(old.types).toEqual(['delta', 'done']);
    expect(old.reply).toBe('Sure.');
    expect(requests.at(-1)!.tools).toBeUndefined();
    expect(requests.at(-1)!.instructions).not.toContain('Suggesting changes');
  });

  it('keeps exercises that load an injury just mentioned off the list', async () => {
    const u = await userWithPlan();
    await ask(u.supabaseId, [], { message: 'What about Friday?' });
    expect(requests.at(-1)!.instructions).toContain('- Barbell_Squat:');
    await ask(u.supabaseId, [], {
      message: 'My lower back hurts since Monday',
    });
    expect(requests.at(-1)!.instructions).not.toContain('- Barbell_Squat:');
  });

  it('goes when the account is deleted', async () => {
    const u = await db.user();
    await ask(u.supabaseId, [addHabit('Stretch')]);
    await db.prisma.user.delete({ where: { id: u.id } });
    expect(
      await db.prisma.coachSuggestion.count({ where: { userId: u.id } }),
    ).toBe(0);
  });
});
