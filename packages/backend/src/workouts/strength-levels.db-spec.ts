import { TestDb } from '../test-utils/db';
import { StrengthLevelsService } from './strength-levels.service';

const BENCH = 'Barbell_Bench_Press_-_Medium_Grip';
const SUMO = 'Sumo_Deadlift';

describe('StrengthLevelsService (database)', () => {
  const db = new TestDb();
  const service = new StrengthLevelsService(db.prisma);
  afterAll(() => db.cleanup());

  const birthday = (age: number) =>
    new Date(Date.UTC(new Date().getUTCFullYear() - age, 0, 1));

  async function lifter(data: Record<string, unknown> = {}) {
    const u = await db.user();
    await db.prisma.user.update({
      where: { id: u.id },
      data: {
        gender: 'male',
        weightKg: 82,
        dateOfBirth: birthday(30),
        showStrengthLevels: true,
        ...data,
      },
    });
    return u;
  }

  let n = 0;
  async function train(
    userId: string,
    daysAgo: number,
    sets: {
      exerciseId: string;
      reps: number;
      weightKg: number;
      warmup?: boolean;
    }[],
  ) {
    const startedAt = new Date(Date.now() - daysAgo * 86_400_000);
    const log = await db.prisma.activityLog.create({
      data: { userId, activityType: 'strength', durationMin: 45 },
    });
    await db.prisma.workoutSession.create({
      data: {
        userId,
        clientId: `levels-${++n}`,
        activityLogId: log.id,
        startedAt,
        endedAt: startedAt,
        sets: { create: sets.map((s, order) => ({ ...s, userId, order })) },
      },
    });
  }

  it('compares the best recent lift, and leaves out what does not count', async () => {
    const u = await lifter();
    await train(u.id, 200, [{ exerciseId: BENCH, reps: 1, weightKg: 180 }]);
    await train(u.id, 10, [
      { exerciseId: BENCH, reps: 1, weightKg: 170, warmup: true },
      { exerciseId: BENCH, reps: 15, weightKg: 160 },
      { exerciseId: BENCH, reps: 5, weightKg: 100 },
      { exerciseId: SUMO, reps: 1, weightKg: 200 },
    ]);
    const r = await service.levels(u.supabaseId, 0);
    const [squat, bench, deadlift] = r.lifts;
    expect(squat).toMatchObject({ lift: 'squat', best: null, levels: [] });
    expect(bench.best).toMatchObject({ exerciseId: BENCH, e1rm: 116.7 });
    expect(bench.levels).toHaveLength(1);
    expect(bench.levels[0].sex).toBe('M');
    expect(bench.levels[0].percentile).toBeGreaterThan(15);
    expect(bench.levels[0].percentile).toBeLessThan(45);
    expect(deadlift.best).toMatchObject({ exerciseId: SUMO, e1rm: 200 });
  });

  it('shows both comparisons when no sex is given', async () => {
    const u = await lifter({ gender: 'other' });
    await train(u.id, 1, [{ exerciseId: BENCH, reps: 1, weightKg: 80 }]);
    const { lifts } = await service.levels(u.supabaseId, 0);
    const [men, women] = lifts[1].levels;
    expect([men.sex, women.sex]).toEqual(['M', 'F']);
    expect(women.percentile).toBeGreaterThan(men.percentile);
  });

  it('compares nothing until it is turned on', async () => {
    const u = await lifter({ showStrengthLevels: false });
    await train(u.id, 1, [{ exerciseId: BENCH, reps: 1, weightKg: 100 }]);
    expect(await service.levels(u.supabaseId, 0)).toMatchObject({
      available: true,
      enabled: false,
      lifts: [],
    });
  });

  it('is not offered after a "yes" to the eating-disorder question', async () => {
    const u = await lifter({ edScreen: 'yes' });
    await train(u.id, 1, [{ exerciseId: BENCH, reps: 1, weightKg: 100 }]);
    expect(await service.levels(u.supabaseId, 0)).toMatchObject({
      available: false,
      enabled: false,
      lifts: [],
    });
  });

  it('asks for what is missing', async () => {
    const u = await lifter({ weightKg: null, dateOfBirth: null });
    expect(await service.levels(u.supabaseId, 0)).toMatchObject({
      missing: ['weight', 'dateOfBirth'],
      lifts: [],
    });
  });

  it('gives no level outside the data', async () => {
    const u = await lifter({ weightKg: 50 });
    await train(u.id, 1, [{ exerciseId: BENCH, reps: 1, weightKg: 70 }]);
    const r = await service.levels(u.supabaseId, 0);
    expect(r.outside).toBe('bodyweight');
    expect(r.lifts[1].best?.e1rm).toBe(70);
    expect(r.lifts[1].levels).toEqual([]);
  });
});
