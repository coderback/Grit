import type OpenAI from 'openai';
import { ACTIVITY_TYPES } from '../activity/activity.constants';
import { MAX_ACTIVE_HABITS } from '../habits/habits.constants';
import {
  describePlanChange,
  trainingCount,
  type ChangeGroup,
} from '../workout-plan/plan-changes';
import { normalizePlanDays, type PlanDay } from '../workout-plan/plan-days';
import { WEEKDAYS, type Weekday } from '../workout-plan/workout-plan.dto';
import { isCycleNote } from './coach-memory';

/**
 * Changes the coach can suggest to the workout plan and habits. The model
 * calls one of these tools; the server checks what it asked for and stores
 * it. Nothing changes until the user accepts.
 */

/** Suggestions kept from one reply, at most. */
export const MAX_PER_REPLY = 3;
const MAX_REASON = 300;
const MAX_TRAINING_DAYS = 6;
const MAX_SESSION_MIN = 90;

export const PLAN_TOOL = 'suggest_plan_change';
export const HABIT_TOOL = 'suggest_habit_change';

export interface PlanPayload {
  before: PlanDay[]; // only the days that change
  after: PlanDay[];
}
export interface HabitPayload {
  action: 'add' | 'change' | 'remove';
  habitId?: string;
  before?: { name: string; emoji: string };
  after?: { name: string; emoji: string };
}
export type Draft =
  | { kind: 'plan'; reason: string; payload: PlanPayload }
  | { kind: 'habit'; reason: string; payload: HabitPayload };

export interface HabitRef {
  id: string;
  name: string;
  emoji: string;
}

/** What the model may refer to in one chat turn. */
export interface SuggestContext {
  plan: {
    days: PlanDay[];
    nextSession: number;
    location: string;
  } | null;
  habits: HabitRef[];
  /** Exercises that suit where they train, their level and injuries */
  library: { id: string; name: string; equipment: string[] }[];
  edScreen: string | null;
}

/** What the model is told about a suggestion, before it writes its reply. */
export const OFFERED =
  "Done: the card with this change is now under your reply, waiting for their answer. If they asked for another change you haven't offered yet, offer it now. Otherwise write the reply itself, in one to three sentences: respond to what they said, and mention what the change does for them. The card already lists it and has the buttons, so don't explain those. Write it as something you've suggested: not as already changed, and not as something you can't do.";
export const notOffered = (why: string) =>
  `Not offered: ${why}. They see no card for this. In your reply, say kindly and briefly why you're not suggesting it, and suggest something better that fits your rules.`;

/** The model asked for something that can't be offered. The message is for the model. */
export class SuggestionError extends Error {}

const habitRef = (i: number) => `h${i + 1}`;

/**
 * The exercises a changed day may hold: the library's shortlist plus what's
 * in the plan already, including ones the user typed in ("custom_1").
 */
export function exerciseRefs(ctx: SuggestContext) {
  const refs = new Map<string, { exerciseId?: string; name: string }>();
  for (const e of ctx.library) {
    refs.set(e.id, { exerciseId: e.id, name: e.name.slice(0, 80) });
  }
  let custom = 0;
  const byName = new Map<string, string>();
  for (const e of ctx.plan?.days.flatMap((d) => d.exercises) ?? []) {
    if (e.exerciseId) {
      refs.set(e.exerciseId, { exerciseId: e.exerciseId, name: e.name });
    } else if (!byName.has(e.name)) {
      const ref = `custom_${++custom}`;
      byName.set(e.name, ref);
      refs.set(ref, { name: e.name });
    }
  }
  return { refs, byName };
}

const reasonSchema = {
  type: 'string',
  description:
    'One short sentence to the user on why, shown on the card with the change.',
};

/** The tools to offer. No plan yet means no plan tool. */
export function suggestTools(ctx: SuggestContext): OpenAI.Responses.Tool[] {
  const tools: OpenAI.Responses.Tool[] = [
    {
      type: 'function',
      name: HABIT_TOOL,
      description:
        "Offer one change to the user's daily habits, for them to accept or decline.",
      strict: true,
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['action', 'habit', 'name', 'emoji', 'reason'],
        properties: {
          action: { type: 'string', enum: ['add', 'change', 'remove'] },
          habit: {
            type: 'string',
            enum: ['new', ...ctx.habits.map((_, i) => habitRef(i))],
            description: '"new" when adding, otherwise the habit\'s ref.',
          },
          name: {
            type: 'string',
            description:
              'The habit as it should read, under 40 characters, small enough to tick off every day, e.g. "10-minute walk after lunch". Empty when removing.',
          },
          emoji: {
            type: 'string',
            description: 'One emoji. Empty when removing.',
          },
          reason: reasonSchema,
        },
      },
    },
  ];
  if (ctx.plan) {
    tools.push({
      type: 'function',
      name: PLAN_TOOL,
      description:
        "Offer a change to the user's weekly workout plan, for them to accept or decline. Give every day that changes in full, as it should be afterwards, and leave out days that stay the same.",
      strict: true,
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['days', 'reason'],
        properties: {
          days: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: [
                'day',
                'rest',
                'title',
                'activityType',
                'durationMin',
                'exercises',
              ],
              properties: {
                day: { type: 'string', enum: [...WEEKDAYS] },
                rest: { type: 'boolean' },
                title: { type: 'string' },
                activityType: { type: 'string', enum: [...ACTIVITY_TYPES] },
                durationMin: { type: 'integer' },
                exercises: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['exercise', 'detail'],
                    properties: {
                      exercise: {
                        type: 'string',
                        enum: [...exerciseRefs(ctx).refs.keys()],
                      },
                      detail: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
          reason: reasonSchema,
        },
      },
    });
  }
  return tools;
}

/** The part of the coach's instructions about suggesting changes. */
export function suggestInstructions(
  ctx: SuggestContext,
  recent: { status: string; summary: string }[],
): string {
  const { byName } = exerciseRefs(ctx);
  const habits = ctx.habits.length
    ? ctx.habits
        .map((h, i) => `- ${habitRef(i)}: ${h.emoji} ${h.name}`)
        .join('\n')
    : '- none yet';
  let session = 0;
  const plan = ctx.plan
    ? `Their workout plan (${ctx.plan.location === 'gym' ? 'at a gym' : 'at home, no equipment'}; session ${ctx.plan.nextSession} is next):
${ctx.plan.days
  .map((d) =>
    d.rest
      ? `- ${d.day}: rest, "${d.title}"`
      : `- ${d.day}: session ${++session}, "${d.title}", ${d.activityType}, ${d.durationMin} min: ${d.exercises.map((e) => `${e.exerciseId ?? byName.get(e.name)} (${e.name}) ${e.detail}`).join('; ')}`,
  )
  .join('\n')}

Exercises you can bring into the plan (they suit the user's equipment, level and injuries; there are no others):
${ctx.library.map((e) => `- ${e.id}: ${e.name} (${e.equipment.join('/')})`).join('\n')}`
    : "They have no workout plan yet. If they want one, or a change to one, tell them to build it on the Workout plan screen; you can't create it from here.";

  return `Suggesting changes:
You can offer changes to their workout plan and habits with the tools. Each one appears under your reply as a card they can accept or decline. Nothing changes until they accept.
- Use a tool when they ask for a change, agree to one you raised, or tell you something that makes the current plan or habit a bad fit (an injury, a day they can't train, a habit they keep missing). If you recommend a specific change to their plan or habits, offer it with the tool rather than only describing it. For other questions, just answer.
- Make the smallest change that does the job. Keep every other exercise, order, detail and title exactly as it is. A shorter or longer session needs fewer or more sets or exercises to match (a set with its rest takes about 3 minutes). To move a workout, give both days: the new day with the workout, and the old day as rest (or with what it swaps with).
- When a day changes to rest: rest true, title "Rest", activityType "other", durationMin 0, no exercises.
- Exercise detail is a rep range like "3 × 8–12", seconds for holds like "3 × 30 s", or a time for cardio like "20 min easy pace". Sessions stay at or under ${MAX_SESSION_MIN} minutes, with at least one and at most ${MAX_TRAINING_DAYS} training days a week.
- With pain or an injury, swap what loads the sore area for something that doesn't, or take it out, and keep the rest of the day. Only make it a rest day if nothing suitable is left. Say to see a doctor or physio if it's severe, or doesn't settle.
- Habits are small daily actions. Never suggest one about skipping meals, fasting, cutting out food groups, eating less, daily weighing, supplements or medicine.${ctx.habits.length >= MAX_ACTIVE_HABITS ? ` They already have ${MAX_ACTIVE_HABITS} habits, the most GRIT allows, so don't suggest adding one.` : ''}
- When they ask for several changes, offer all of them at once, with one tool call for each habit and one for the plan (at most ${MAX_PER_REPLY} calls). Don't add changes they didn't ask for or need. Never say a change is done: it's ready for them to accept.
- If they agree to a change whose card is still waiting for their answer, don't offer it again: tell them to accept it on the card above. Don't repeat something they declined unless they ask.

${plan}

Their habits:
${habits}${
    recent.length
      ? `

Your recent suggestions:
${recent.map((r) => `- ${r.summary}: ${r.status}`).join('\n')}`
      : ''
  }`;
}

const clean = (s: unknown, max: number) =>
  (typeof s === 'string' ? s : '').replace(/\s+/g, ' ').trim().slice(0, max);

// A second check on habit names, whatever the model was told: nothing that
// encourages restricting, purging, or taking medicine or supplements
const RESTRICTIVE =
  /\bfast(?:s|ing|ed)?\b(?!\s+(?:walk|pace|feet))|\b(?:skip|miss)(?:ping)?\s+(?:\w+\s+)?(?:meals?|breakfast|lunch|dinner|snacks?)\b|\bno (?:carbs?|sugar|fat|food|eating|snack\w*)\b|\beat(?:ing)? less\b|\bunder \d[\d,]*\s*(?:k?cal|calories)\b|\bcalorie (?:deficit|cut)\b|\bcut(?:ting)? (?:out )?(?:calories|carbs|sugar|fat)\b|\bdetox\b|\bcleanse\b|\blaxative|\bburn off\b/i;
const MEDICAL =
  /\b(?:medication|medicine|pills?|tablets?|capsules?|supplements?|creatine|vitamins?|ozempic|wegovy|mounjaro|zepbound|semaglutide|tirzepatide|insulin|metformin|fat burners?|dos(?:e|age))\b/i;
// For someone who told GRIT about an eating disorder, no numbers either
const TRACKING =
  /\bweigh(?:t|ing|-?ins?)?\b(?!\s+(?:train|lift|room|session))|\bcalorie|\bkcal\b|\bmacros?\b|\blog(?:ging)? (?:food|meals?)\b/i;

export function habitNameAllowed(name: string, edScreen: string | null) {
  return !(
    RESTRICTIVE.test(name) ||
    MEDICAL.test(name) ||
    isCycleNote(name) ||
    (edScreen === 'yes' && TRACKING.test(name))
  );
}

function oneEmoji(raw: unknown, fallback: string) {
  const first = [
    ...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(
      clean(raw, 40),
    ),
  ][0]?.segment;
  return first &&
    first.length <= 16 &&
    /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(first)
    ? first
    : fallback;
}

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

function habitDraft(args: Record<string, unknown>, ctx: SuggestContext): Draft {
  const reason = clean(args.reason, MAX_REASON);
  const current = ctx.habits.find((_, i) => habitRef(i) === args.habit);
  const action = args.action;

  if (action === 'remove') {
    if (!current) throw new SuggestionError('no such habit to remove');
    return {
      kind: 'habit',
      reason,
      payload: {
        action,
        habitId: current.id,
        before: { name: current.name, emoji: current.emoji },
      },
    };
  }
  if (action !== 'add' && action !== 'change') {
    throw new SuggestionError('unknown habit action');
  }

  const name = clean(args.name, 60);
  if (!name) throw new SuggestionError('habit without a name');
  if (!habitNameAllowed(name, ctx.edScreen)) {
    throw new SuggestionError(
      "GRIT doesn't suggest habits about restricting food, weighing or counting for people it could harm, supplements, medicine or menstrual cycles",
    );
  }
  if (ctx.habits.some((h) => h !== current && sameName(h.name, name))) {
    throw new SuggestionError('they already have this habit');
  }

  if (action === 'add') {
    if (ctx.habits.length >= MAX_ACTIVE_HABITS) {
      throw new SuggestionError(
        `they already have ${MAX_ACTIVE_HABITS} habits, the most GRIT allows`,
      );
    }
    return {
      kind: 'habit',
      reason,
      payload: { action, after: { name, emoji: oneEmoji(args.emoji, '✅') } },
    };
  }
  if (!current) throw new SuggestionError('no such habit to change');
  const after = { name, emoji: oneEmoji(args.emoji, current.emoji) };
  if (after.name === current.name && after.emoji === current.emoji) {
    throw new SuggestionError('nothing would change');
  }
  return {
    kind: 'habit',
    reason,
    payload: {
      action,
      habitId: current.id,
      before: { name: current.name, emoji: current.emoji },
      after,
    },
  };
}

function planDraft(args: Record<string, unknown>, ctx: SuggestContext): Draft {
  if (!ctx.plan) throw new SuggestionError('no plan to change');
  if (!Array.isArray(args.days) || !args.days.length) {
    throw new SuggestionError('no days');
  }
  const { refs } = exerciseRefs(ctx);
  const raw = (args.days as Record<string, unknown>[]).map((d) => ({
    day: d.day,
    rest: d.rest,
    title: clean(d.title, 60),
    activityType: d.activityType,
    durationMin: d.durationMin,
    exercises: (Array.isArray(d.exercises) ? d.exercises : []).map(
      (e: { exercise?: string; detail?: string }) => {
        const ref = refs.get(String(e.exercise));
        // Dropping it silently would offer a different change than described
        if (!ref) throw new SuggestionError(`unknown exercise ${e.exercise}`);
        return { ...ref, detail: clean(e.detail, 60) };
      },
    ),
  }));

  let changed: PlanDay[];
  try {
    const asked = new Set(raw.map((d) => d.day));
    changed = normalizePlanDays(raw).filter((d) => asked.has(d.day));
  } catch (err) {
    throw new SuggestionError((err as Error).message);
  }

  const before = ctx.plan.days;
  const after = mergeDays(before, changed);
  const groups = describePlanChange(before, after);
  if (!groups.length) throw new SuggestionError('nothing would change');
  const count = trainingCount(after);
  if (!count)
    throw new SuggestionError('the plan needs at least one training day');
  if (count > Math.max(MAX_TRAINING_DAYS, trainingCount(before))) {
    throw new SuggestionError(
      `the plan can have at most ${MAX_TRAINING_DAYS} training days`,
    );
  }
  const days = after.filter((d, i) => describePlanChange([before[i]], [d])[0]);
  const longest = Math.max(
    MAX_SESSION_MIN,
    ...before.map((d) => d.durationMin),
  );
  for (const d of days) {
    if (d.rest) continue;
    if (!d.exercises.length)
      throw new SuggestionError('a training day needs at least one exercise');
    if (d.durationMin < 5 || d.durationMin > longest) {
      throw new SuggestionError(`sessions must be 5 to ${longest} minutes`);
    }
  }
  return {
    kind: 'plan',
    reason: clean(args.reason, MAX_REASON),
    payload: {
      before: before.filter((b) => days.some((d) => d.day === b.day)),
      after: days,
    },
  };
}

/** The plan with some of its days replaced. */
export function mergeDays(days: PlanDay[], changed: PlanDay[]): PlanDay[] {
  const byDay = new Map<Weekday, PlanDay>(changed.map((d) => [d.day, d]));
  return days.map((d) => byDay.get(d.day) ?? d);
}

/** Checks one tool call. Throws a SuggestionError if it can't be offered. */
export function readToolCall(
  name: string,
  args: string,
  ctx: SuggestContext,
): Draft {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(args) as Record<string, unknown>;
  } catch {
    throw new SuggestionError('arguments were not valid JSON');
  }
  if (name === PLAN_TOOL) return planDraft(parsed, ctx);
  if (name === HABIT_TOOL) return habitDraft(parsed, ctx);
  throw new SuggestionError(`unknown tool ${name}`);
}

/** The title and lines the app shows on the card. */
export function describeDraft(draft: Pick<Draft, 'kind' | 'payload'>): {
  title: string;
  changes: ChangeGroup[];
} {
  if (draft.kind === 'plan') {
    const p = draft.payload as PlanPayload;
    return {
      title: 'Change your workout plan',
      changes: describePlanChange(p.before, p.after),
    };
  }
  const p = draft.payload as HabitPayload;
  const text = (h?: { name: string; emoji: string }) =>
    h ? `${h.emoji} ${h.name}` : '';
  if (p.action === 'add') {
    return {
      title: 'Add a habit',
      changes: [{ label: '', lines: [{ op: 'add', text: text(p.after) }] }],
    };
  }
  if (p.action === 'remove') {
    return {
      title: 'Remove a habit',
      changes: [{ label: '', lines: [{ op: 'remove', text: text(p.before) }] }],
    };
  }
  return {
    title: 'Change a habit',
    changes: [
      {
        label: '',
        lines: [{ op: 'change', text: `${text(p.before)} → ${text(p.after)}` }],
      },
    ],
  };
}

/** One line for the coach's own notes on what it offered before. */
export function summarizeDraft(draft: Pick<Draft, 'kind' | 'payload'>): string {
  const { title, changes } = describeDraft(draft);
  const what = changes
    .map((g) => {
      const lines = g.lines.slice(0, 4).map((l) => {
        const sign = { add: '+', remove: '−', change: '' }[l.op];
        return `${sign}${l.text}`;
      });
      return [g.label, lines.join(', ')].filter(Boolean).join(' ');
    })
    .join('; ');
  return `${title} (${what})`.slice(0, 300);
}
