import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  type AIMessage,
  type CoachSuggestion,
  type User,
} from '@prisma/client';
import type OpenAI from 'openai';
import { PrismaService } from '../prisma/prisma.service';
import { ExercisesService } from '../exercises/exercises.service';
import { MAX_ACTIVE_HABITS } from '../habits/habits.constants';
import { normalizePlanDays, type PlanDay } from '../workout-plan/plan-days';
import {
  nextSessionAfter,
  sameDay,
  trainingCount,
} from '../workout-plan/plan-changes';
import {
  MAX_PER_REPLY,
  OFFERED,
  SuggestionError,
  describeDraft,
  notOffered,
  mergeDays,
  readToolCall,
  suggestInstructions,
  suggestTools,
  summarizeDraft,
  type Draft,
  type HabitPayload,
  type HabitRef,
  type PlanPayload,
  type SuggestContext,
} from './coach-suggestions';

// Earlier suggestions the coach is reminded of, so it doesn't repeat them
const RECENT = 6;

type Db = PrismaService | Prisma.TransactionClient;
type Row = Pick<
  CoachSuggestion,
  'id' | 'messageId' | 'kind' | 'reason' | 'payload' | 'status'
>;

/** What the user's plan and habits look like now. */
interface Current {
  days: PlanDay[] | null;
  habits: HabitRef[];
}

/** A suggestion as the app shows it. */
export interface SuggestionView {
  id: string;
  kind: 'plan' | 'habit';
  action: 'add' | 'change' | 'remove';
  /** outdated: still open, but the plan or habit has changed since */
  status: 'open' | 'accepted' | 'dismissed' | 'replaced' | 'outdated';
  title: string;
  reason: string;
  changes: ReturnType<typeof describeDraft>['changes'];
}

const asDraft = (row: Row) =>
  ({ kind: row.kind, payload: row.payload }) as unknown as Draft;

/** Whether what a suggestion changes is still as it was when offered. */
function stillFits(row: Row, now: Current): boolean {
  const draft = asDraft(row);
  if (draft.kind === 'plan') {
    return (
      !!now.days &&
      draft.payload.before.every((b) => {
        const day = now.days!.find((d) => d.day === b.day);
        return !!day && sameDay(day, b);
      })
    );
  }
  const p = draft.payload;
  const taken = (name: string) =>
    now.habits.some(
      (h) =>
        h.id !== p.habitId &&
        h.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );
  if (p.after && taken(p.after.name)) return false;
  if (p.action === 'add') return true;
  const habit = now.habits.find((h) => h.id === p.habitId);
  return (
    !!habit && habit.name === p.before?.name && habit.emoji === p.before.emoji
  );
}

function toView(row: Row, now: Current): SuggestionView {
  const draft = asDraft(row);
  const open = row.status === 'open';
  return {
    id: row.id,
    kind: draft.kind,
    action: draft.kind === 'habit' ? draft.payload.action : 'change',
    status:
      open && !stillFits(row, now)
        ? 'outdated'
        : (row.status as SuggestionView['status']),
    reason: row.reason,
    ...describeDraft(draft),
  };
}

function storedDays(days: unknown): PlanDay[] | null {
  try {
    return normalizePlanDays(days);
  } catch {
    return null;
  }
}

/**
 * Changes to the workout plan and habits the coach offers in chat: what it
 * may offer, keeping its offers, and making the change once accepted.
 */
@Injectable()
export class SuggestionsService {
  private readonly logger = new Logger(SuggestionsService.name);

  constructor(
    private prisma: PrismaService,
    private exercises: ExercisesService,
  ) {}

  private async current(db: Db, userId: string): Promise<Current> {
    const [plan, habits] = await Promise.all([
      db.workoutPlan.findUnique({ where: { userId }, select: { days: true } }),
      db.habit.findMany({
        where: { userId, isActive: true },
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true, emoji: true },
      }),
    ]);
    return { days: plan ? storedDays(plan.days) : null, habits };
  }

  /** The tools and instructions for one chat turn. */
  async prepare(
    user: User,
    message: string,
  ): Promise<{
    ctx: SuggestContext;
    tools: OpenAI.Responses.Tool[];
    instructions: string;
  }> {
    const [plan, now, notes, recent] = await Promise.all([
      this.prisma.workoutPlan.findUnique({ where: { userId: user.id } }),
      this.current(this.prisma, user.id),
      this.prisma.coachMemory.findMany({
        where: { userId: user.id },
        select: { text: true },
      }),
      this.prisma.coachSuggestion.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: RECENT,
      }),
    ]);
    const ctx: SuggestContext = {
      plan:
        plan && now.days
          ? {
              days: now.days,
              nextSession: plan.nextSession,
              location: plan.location,
            }
          : null,
      habits: now.habits,
      // An injury mentioned just now counts too: it may not be a note yet
      library:
        plan && now.days
          ? await this.exercises.shortlist({
              location: plan.location,
              activityLevel: user.activityLevel,
              notes: [...notes.map((n) => n.text), message],
            })
          : [],
      edScreen: user.edScreen,
    };
    const words: Record<SuggestionView['status'], string> = {
      open: 'waiting for their answer',
      accepted: 'accepted',
      dismissed: 'declined',
      replaced: 'replaced by a newer one',
      outdated: 'no longer applies',
    };
    return {
      ctx,
      tools: suggestTools(ctx),
      instructions: suggestInstructions(
        ctx,
        recent.reverse().map((r) => ({
          summary: summarizeDraft(asDraft(r)),
          status: words[toView(r, now).status],
        })),
      ),
    };
  }

  /**
   * Checks the model's tool calls. Ones that can't be offered are dropped,
   * and the results tell the model what the user will and won't see.
   * `earlier` holds what's already offered with this reply.
   */
  read(
    calls: { call_id: string; name: string; arguments: string }[],
    ctx: SuggestContext,
    earlier: Draft[] = [],
  ) {
    const drafts: Draft[] = [];
    const results: OpenAI.Responses.ResponseInputItem.FunctionCallOutput[] = [];
    // One plan change per reply, and one change per habit
    const keyOf = (d: Draft) =>
      d.kind === 'plan'
        ? 'plan'
        : (d.payload.habitId ?? `new:${d.payload.after?.name.toLowerCase()}`);
    const seen = new Set(earlier.map(keyOf));
    for (const call of calls) {
      let output = OFFERED;
      try {
        const draft = readToolCall(call.name, call.arguments, ctx);
        const key = keyOf(draft);
        if (seen.has(key) || seen.size >= MAX_PER_REPLY) {
          throw new SuggestionError(
            'it repeats another suggestion here, or there are too many at once',
          );
        }
        seen.add(key);
        drafts.push(draft);
      } catch (err) {
        const why = (err as Error).message;
        this.logger.warn(`Coach suggestion dropped (${call.name}): ${why}`);
        output = notOffered(why);
      }
      results.push({
        type: 'function_call_output',
        call_id: call.call_id,
        output,
      });
    }
    return { drafts, results };
  }

  /** Keeps what the coach offered with a reply. A new plan change replaces an open one. */
  async save(
    message: Pick<AIMessage, 'id' | 'userId'>,
    drafts: Draft[],
  ): Promise<SuggestionView[]> {
    const { userId } = message;
    const rows = await this.prisma.$transaction(async (tx) => {
      if (drafts.some((d) => d.kind === 'plan')) {
        await tx.coachSuggestion.updateMany({
          where: { userId, kind: 'plan', status: 'open' },
          data: { status: 'replaced', decidedAt: new Date() },
        });
      }
      const created: CoachSuggestion[] = [];
      for (const d of drafts) {
        created.push(
          await tx.coachSuggestion.create({
            data: {
              userId,
              messageId: message.id,
              kind: d.kind,
              reason: d.reason,
              payload: d.payload as unknown as Prisma.InputJsonValue,
            },
          }),
        );
      }
      return created;
    });
    const now = await this.current(this.prisma, userId);
    return rows.map((r) => toView(r, now));
  }

  /** The suggestions made with these messages, by message id. */
  async forMessages(userId: string, messageIds: string[]) {
    const rows = await this.prisma.coachSuggestion.findMany({
      where: { userId, messageId: { in: messageIds } },
      orderBy: { createdAt: 'asc' },
    });
    const out = new Map<string, SuggestionView[]>();
    if (!rows.length) return out;
    const now = await this.current(this.prisma, userId);
    for (const row of rows) {
      const list = out.get(row.messageId) ?? [];
      list.push(toView(row, now));
      out.set(row.messageId, list);
    }
    return out;
  }

  private async own(db: Db, supabaseId: string, id: string) {
    const row = await db.coachSuggestion.findFirst({
      where: { id, user: { supabaseId } },
    });
    if (!row) throw new NotFoundException('Suggestion not found');
    return row;
  }

  /** Makes the change. Accepting twice does it once. */
  async accept(supabaseId: string, id: string): Promise<SuggestionView> {
    return this.prisma.$transaction(async (tx) => {
      const { userId } = await this.own(tx, supabaseId, id);
      // One decision at a time per user, so two taps can't both apply
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`suggest:${userId}`}))`;
      const row = await this.own(tx, supabaseId, id);
      const now = await this.current(tx, userId);
      if (row.status === 'accepted') return toView(row, now);
      if (row.status !== 'open') {
        throw new ConflictException('This suggestion is no longer open.');
      }
      const draft = asDraft(row);
      if (!stillFits(row, now)) {
        throw new ConflictException(
          draft.kind === 'plan'
            ? 'Your plan has changed since this was suggested. Ask your coach again.'
            : 'Your habits have changed since this was suggested. Ask your coach again.',
        );
      }
      if (draft.kind === 'plan') {
        await this.applyPlan(tx, userId, draft.payload);
      } else {
        await this.applyHabit(tx, userId, draft.payload, now);
      }
      const done = await tx.coachSuggestion.update({
        where: { id },
        data: { status: 'accepted', decidedAt: new Date() },
      });
      return toView(done, now);
    });
  }

  private async applyPlan(
    tx: Prisma.TransactionClient,
    userId: string,
    { after }: PlanPayload,
  ) {
    const plan = await tx.workoutPlan.findUniqueOrThrow({ where: { userId } });
    const before = normalizePlanDays(plan.days);
    const days = normalizePlanDays(mergeDays(before, after));
    // Only if the plan is still the one just checked
    const { count } = await tx.workoutPlan.updateMany({
      where: { id: plan.id, updatedAt: plan.updatedAt },
      data: {
        days: days as unknown as Prisma.InputJsonValue,
        daysPerWeek: trainingCount(days),
        nextSession: nextSessionAfter(before, days, plan.nextSession),
      },
    });
    if (!count) {
      throw new ConflictException('Your plan just changed. Try again.');
    }
  }

  private async applyHabit(
    tx: Prisma.TransactionClient,
    userId: string,
    p: HabitPayload,
    now: Current,
  ) {
    if (p.action === 'add') {
      if (now.habits.length >= MAX_ACTIVE_HABITS) {
        throw new ConflictException(
          `You can track up to ${MAX_ACTIVE_HABITS} habits at a time. Remove one first.`,
        );
      }
      await tx.habit.create({ data: { userId, ...p.after! } });
      return;
    }
    await tx.habit.updateMany({
      where: { id: p.habitId, userId, isActive: true },
      // Removed habits keep their history, as when removed on the Habits tab
      data: p.action === 'remove' ? { isActive: false } : p.after!,
    });
  }

  async dismiss(supabaseId: string, id: string): Promise<SuggestionView> {
    const { userId } = await this.own(this.prisma, supabaseId, id);
    await this.prisma.coachSuggestion.updateMany({
      where: { id, status: 'open' },
      data: { status: 'dismissed', decidedAt: new Date() },
    });
    const row = await this.own(this.prisma, supabaseId, id);
    return toView(row, await this.current(this.prisma, userId));
  }
}
