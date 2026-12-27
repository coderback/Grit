import type { PlanDay } from './plan-days';
import type { Weekday } from './workout-plan.dto';

/** One line of a change, for the app to show: what goes, comes or changes. */
export interface ChangeLine {
  op: 'add' | 'remove' | 'change';
  text: string;
}
export interface ChangeGroup {
  label: string;
  lines: ChangeLine[];
}

const DAY_NAMES: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

type Exercise = PlanDay['exercises'][number];
const keyOf = (e: Exercise) => e.exerciseId ?? e.name.toLowerCase();
const withDetail = (e: Exercise) =>
  [e.name, e.detail].filter(Boolean).join(' ');

/** What a day trains, whatever weekday it's on. */
const contentKey = (d: PlanDay) =>
  JSON.stringify([
    d.title,
    d.activityType,
    d.durationMin,
    d.exercises.map((e) => [keyOf(e), e.detail]),
  ]);

/** Same content, field by field (the order of keys in stored JSON can differ). */
export function sameDay(a: PlanDay, b: PlanDay) {
  return (
    a.day === b.day && a.rest === b.rest && contentKey(a) === contentKey(b)
  );
}

export const trainingCount = (days: PlanDay[]) =>
  days.filter((d) => !d.rest).length;

/**
 * Which session comes next once the plan's days have changed. It stays with
 * the workout that was next, even if that moved to another day. If that
 * workout is gone, it's the one after it, so no session is skipped.
 */
export function nextSessionAfter(
  before: PlanDay[],
  after: PlanDay[],
  next: number,
): number {
  const was = before.filter((d) => !d.rest);
  const now = after.filter((d) => !d.rest);
  if (!was.length || !now.length) return 1;
  const due = was[Math.min(Math.max(next, 1), was.length) - 1];

  const sameWorkout = now.filter((d) => contentKey(d) === contentKey(due));
  const match =
    sameWorkout.find((d) => d.day === due.day) ??
    // Moved, unless it's a copy of a workout that was already on that day
    sameWorkout.find(
      (d) =>
        !before.some(
          (b) => b.day === d.day && !b.rest && contentKey(b) === contentKey(d),
        ),
    ) ??
    now.find((d) => d.day === due.day);
  if (match) return now.indexOf(match) + 1;

  const position = after.findIndex((d) => d.day === due.day);
  const later = after.slice(position + 1).find((d) => !d.rest);
  return later ? now.indexOf(later) + 1 : 1;
}

function exerciseLines(before: Exercise[], after: Exercise[]): ChangeLine[] {
  const left = [...before];
  const kept: Exercise[] = [];
  const changed: ChangeLine[] = [];
  const added: ChangeLine[] = [];
  for (const e of after) {
    const i = left.findIndex((b) => keyOf(b) === keyOf(e));
    if (i < 0) {
      added.push({ op: 'add', text: withDetail(e) });
      continue;
    }
    const [b] = left.splice(i, 1);
    kept.push(b);
    if (b.detail !== e.detail) {
      changed.push({
        op: 'change',
        text: `${e.name}: ${b.detail || 'no target'} → ${e.detail || 'no target'}`,
      });
    }
  }
  const lines: ChangeLine[] = [
    ...left.map((e): ChangeLine => ({ op: 'remove', text: withDetail(e) })),
    ...added,
    ...changed,
  ];
  const order = before.filter((e) => kept.includes(e));
  if (kept.some((e, i) => e !== order[i])) {
    lines.push({ op: 'change', text: 'Exercises in a new order' });
  }
  return lines;
}

/** What changes on each day, in words the app shows before the user accepts. */
export function describePlanChange(
  before: PlanDay[],
  after: PlanDay[],
): ChangeGroup[] {
  return after.flatMap((to) => {
    const from = before.find((d) => d.day === to.day);
    if (!from || sameDay(from, to)) return [];
    const lines: ChangeLine[] = [];
    if (from.rest !== to.rest) {
      lines.push({
        op: 'change',
        text: to.rest
          ? `${from.title} → ${to.title}`
          : `${from.title} → ${to.title}, ${to.durationMin} min`,
      });
      if (from.rest) lines.push(...exerciseLines([], to.exercises));
    } else {
      if (from.title !== to.title) {
        lines.push({ op: 'change', text: `${from.title} → ${to.title}` });
      }
      if (from.activityType !== to.activityType) {
        const name = (t: string) => t.replace(/_/g, ' ');
        lines.push({
          op: 'change',
          text: `Type: ${name(from.activityType)} → ${name(to.activityType)}`,
        });
      }
      if (from.durationMin !== to.durationMin) {
        lines.push({
          op: 'change',
          text: `${from.durationMin} min → ${to.durationMin} min`,
        });
      }
      lines.push(...exerciseLines(from.exercises, to.exercises));
    }
    return [{ label: DAY_NAMES[to.day], lines }];
  });
}
