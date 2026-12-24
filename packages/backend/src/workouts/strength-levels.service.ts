import { Injectable, NotFoundException } from '@nestjs/common';
import { localDateOf } from '../common/day';
import { ageOn } from '../common/safety';
import { PrismaService } from '../prisma/prisma.service';
import { MAX_E1RM_REPS, epley } from './strength';
import {
  LEVEL_LIFTS,
  LIFT_EXERCISES,
  outsideRange,
  strengthModel,
  strengthPercentile,
  type LevelLift,
  type LifterSex,
} from './strength-levels';

// Meets show what a lifter can do on the day, so compare what the user can do
// now rather than their best ever
export const RECENT_DAYS = 90;

export interface LiftLevel {
  lift: LevelLift;
  /** The library's exercises that count as this lift */
  exerciseIds: string[];
  best: { exerciseId: string; date: string; e1rm: number } | null;
  /** One comparison, or men's and women's when the user hasn't given either */
  levels: { sex: LifterSex; percentile: number }[];
}

@Injectable()
export class StrengthLevelsService {
  constructor(private prisma: PrismaService) {}

  /**
   * How the user's best recent squat, bench press and deadlift compare with
   * competing lifters of their bodyweight and age. Nothing is compared until
   * they turn it on.
   */
  async levels(supabaseId: string, offset: number) {
    const user = await this.prisma.user.findUnique({
      where: { supabaseId },
      select: {
        id: true,
        gender: true,
        weightKg: true,
        dateOfBirth: true,
        edScreen: true,
        showStrengthLevels: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');

    // Ranking strength by bodyweight rewards weighing less, so it isn't
    // offered to someone who has had an eating disorder
    const available = user.edScreen !== 'yes';
    const enabled = available && user.showStrengthLevels;
    const { weightKg, dateOfBirth } = user;
    const age = dateOfBirth ? ageOn(dateOfBirth) : null;
    const missing = [
      ...(weightKg ? [] : ['weight' as const]),
      ...(age == null ? ['dateOfBirth' as const] : []),
    ];
    const base = {
      available,
      enabled,
      missing,
      bodyweightKg: weightKg,
      age,
      dataDate: strengthModel().released,
    };
    if (!enabled || !weightKg || age == null) {
      return { ...base, outside: null, lifts: [] as LiftLevel[] };
    }

    const sexes: LifterSex[] =
      user.gender === 'male'
        ? ['M']
        : user.gender === 'female'
          ? ['F']
          : ['M', 'F'];
    const inRange = sexes.filter((s) => !outsideRange(s, weightKg, age));
    const bests = await this.recentBests(user.id, offset);
    return {
      ...base,
      outside: inRange.length ? null : outsideRange(sexes[0], weightKg, age),
      lifts: LEVEL_LIFTS.map((lift): LiftLevel => {
        const best = bests.get(lift) ?? null;
        return {
          lift,
          exerciseIds: LIFT_EXERCISES[lift],
          best,
          levels: best
            ? inRange.map((sex) => ({
                sex,
                percentile: Math.round(
                  strengthPercentile(sex, lift, weightKg, age, best.e1rm),
                ),
              }))
            : [],
        };
      }),
    };
  }

  /** The best estimated one-rep max for each lift over the last 90 days. */
  private async recentBests(userId: string, offset: number) {
    const sets = await this.prisma.workoutSet.findMany({
      where: {
        userId,
        warmup: false,
        exerciseId: { in: Object.values(LIFT_EXERCISES).flat() },
        weightKg: { gt: 0 },
        reps: { gte: 1, lte: MAX_E1RM_REPS },
        session: {
          startedAt: { gte: new Date(Date.now() - RECENT_DAYS * 86_400_000) },
        },
      },
      select: {
        exerciseId: true,
        reps: true,
        weightKg: true,
        session: { select: { startedAt: true } },
      },
    });
    const bests = new Map<LevelLift, NonNullable<LiftLevel['best']>>();
    for (const s of sets) {
      const lift = LEVEL_LIFTS.find((l) =>
        LIFT_EXERCISES[l].includes(s.exerciseId),
      )!;
      const e1rm = epley(s.weightKg, s.reps)!;
      const best = bests.get(lift);
      if (best && best.e1rm >= e1rm) continue;
      bests.set(lift, {
        exerciseId: s.exerciseId,
        date: localDateOf(s.session.startedAt, offset),
        e1rm,
      });
    }
    return bests;
  }
}
