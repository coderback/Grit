import React, { useMemo } from 'react';
import {
  View, Text, ScrollView, Pressable, RefreshControl, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Svg, {
  Circle, Defs, LinearGradient, Stop, Line, Rect, Path,
} from 'react-native-svg';
import { NudgeCard } from '@/components/coach/NudgeCard';
import { InboxBell } from '@/components/ui/InboxBell';
import { Avatar } from '@/components/ui/Avatar';
import { useFoodLogsForDate } from '@/hooks/useFoodLog';
import { useWeeklySummary } from '@/hooks/useActivityLog';
import { useHabits, useHabitSummary } from '@/hooks/useHabits';
import { Colors } from '@/constants/colors';
import { localDateStr } from '@/lib/date';
import { useMe } from '@/hooks/useMe';
import { ErrorNotice, useQueriesStatus } from '@/components/ui/QueryStatus';
import { ScreenSkeleton } from '@/components/ui/Skeleton';
import { calcMacros } from '@/lib/tdee';
import { isLiftingDay, nextUp, useWorkoutPlan } from '@/hooks/useWorkoutPlan';
import { useStartWorkout } from '@/hooks/useStartWorkout';
import { useWorkoutStore } from '@/stores/workoutStore';
import { useAuthStore } from '@/stores/authStore';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';


function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function todayStr() {
  return localDateStr();
}

// ── CalorieRing ──────────────────────────────────────────────────────────────

function CalorieRing({ eaten, goal, burned = 0 }: { eaten: number; goal: number; burned?: number }) {
  const net = eaten - burned;
  const remaining = Math.max(0, goal - net);
  const pct = Math.min(1, net / Math.max(goal, 1));
  const isOver = net > goal;

  // Smaller on narrow phones, so the numbers beside it stay in the card
  const { width } = useWindowDimensions();
  const size = Math.min(220, width - 188);

  const R = 88, CX = 110, CY = 110;
  const CIRC = 2 * Math.PI * R;
  const filled = pct * CIRC;

  const angle = (-90 + pct * 360) * (Math.PI / 180);
  const dotX = CX + R * Math.cos(angle);
  const dotY = CY + R * Math.sin(angle);

  const tickAngles = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

  return (
    <View style={{ width: size, height: size, flexShrink: 0, position: 'relative' }}>
      <Svg width={size} height={size} viewBox="0 0 220 220" style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={isOver ? Colors.error : Colors.orange} />
            <Stop offset="100%" stopColor={isOver ? '#FF8A80' : '#FF8C5A'} />
          </LinearGradient>
        </Defs>
        {/* Track */}
        <Circle cx={CX} cy={CY} r={R} fill="none" stroke={Colors.surface2} strokeWidth={13} />
        {/* Tick marks */}
        {tickAngles.map((deg) => {
          const rad = (deg - 90) * Math.PI / 180;
          const x1 = CX + (R - 8) * Math.cos(rad);
          const y1 = CY + (R - 8) * Math.sin(rad);
          const x2 = CX + (R + 2) * Math.cos(rad);
          const y2 = CY + (R + 2) * Math.sin(rad);
          return <Line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke={Colors.surface3} strokeWidth={1} />;
        })}
        {/* Progress arc */}
        <Circle
          cx={CX} cy={CY} r={R}
          fill="none"
          stroke={`url(#ringGrad)`}
          strokeWidth={13}
          strokeLinecap="round"
          strokeDasharray={`${filled} ${CIRC}`}
          rotation={-90}
          originX={CX}
          originY={CY}
        />
        {/* Dot at progress head */}
        {pct > 0.01 && pct < 0.99 && (
          <Circle
            cx={dotX} cy={dotY} r={7}
            fill={isOver ? Colors.error : Colors.orange}
            stroke={Colors.dark}
            strokeWidth={2.5}
          />
        )}
      </Svg>
      {/* Center text */}
      <View style={{
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
        alignItems: 'center', justifyContent: 'center', gap: 2,
      }}>
        <Text style={{
          fontSize: 11, color: Colors.muted,
          fontFamily: 'DMSans-Medium',
          letterSpacing: 0.8, textTransform: 'uppercase',
        }}>
          {isOver ? 'over goal' : 'remaining'}
        </Text>
        <Text style={{
          fontSize: remaining >= 1000 ? 36 : 42,
          fontFamily: 'JetBrainsMono-Regular',
          color: isOver ? Colors.error : Colors.text,
          lineHeight: remaining >= 1000 ? 42 : 48,
          letterSpacing: -2,
        }}>
          {Math.round(remaining).toLocaleString()}
        </Text>
        <Text style={{ fontSize: 13, color: Colors.muted, fontFamily: 'DMSans-Regular' }}>kcal</Text>
      </View>
    </View>
  );
}

// ── MacroBar ─────────────────────────────────────────────────────────────────

function MacroBar({ value, goal, color }: { value: number; goal: number; color: string }) {
  const pct = Math.min(1, value / Math.max(goal, 1));
  return (
    <View style={{ height: 5, backgroundColor: Colors.surface2, borderRadius: 999, overflow: 'hidden', marginTop: 6 }}>
      <View style={{ height: '100%', width: `${pct * 100}%`, backgroundColor: color, borderRadius: 999 }} />
    </View>
  );
}

/** The plan's next session (or the workout in progress), or an invitation to get a plan. */
function TodayWorkoutCard() {
  const { data: plan, isLoading } = useWorkoutPlan();
  const userId = useAuthStore((s) => s.session?.user.id);
  const active = useWorkoutStore((s) => (s.active?.ownerId === userId ? s.active : null));
  const startWorkout = useStartWorkout();
  if (isLoading && !active) return null;
  const next = nextUp(plan);
  const lifting = !!next && isLiftingDay(next.day);

  return (
    <Pressable
      onPress={() => router.push(active ? '/workout' : '/plan')}
      accessibilityRole="button"
      accessibilityLabel={active ? 'Workout in progress' : next ? 'Next workout' : 'Get a workout plan'}
      style={({ pressed }) => ({
        backgroundColor: Colors.surface,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: active ? Colors.teal : Colors.border,
        padding: 18,
        gap: 12,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Text style={{ fontSize: 28 }}>{active ? '⏱️' : !plan ? '🗓️' : '🏋️'}</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, color: active ? Colors.teal : Colors.muted, letterSpacing: 0.7, textTransform: 'uppercase', fontFamily: 'DMSans-Medium' }}>
            {active ? 'Workout in progress' : next ? `Next up · Session ${next.number} of ${next.total}` : 'Workout plan'}
          </Text>
          <Text style={{ fontSize: 16, color: Colors.text, fontFamily: 'DMSans-Bold', marginTop: 2 }}>
            {active ? active.title || 'Workout' : !plan ? 'Get a weekly plan from your coach' : next ? next.day.title : 'All rest days this week'}
          </Text>
          {!active && !!next && (
            <Text style={{ fontSize: 12, color: Colors.muted, fontFamily: 'DMSans-Regular', marginTop: 2 }}>
              {next.day.durationMin} min · {next.day.exercises.length} exercises
            </Text>
          )}
        </View>
        <Text style={{ color: Colors.orange, fontSize: 18 }}>›</Text>
      </View>
      {(active || lifting) && (
        <Pressable
          onPress={() => (active ? router.push('/workout') : next && startWorkout({ session: next.number, day: next.day }))}
          accessibilityRole="button"
          style={({ pressed }) => ({ backgroundColor: active ? Colors.teal : Colors.orange, borderRadius: 999, paddingVertical: 11, alignItems: 'center', opacity: pressed ? 0.85 : 1 })}
        >
          <Text style={{ color: '#fff', fontFamily: 'DMSans-Bold', fontSize: 14 }}>{active ? 'Resume workout' : 'Start workout'}</Text>
        </Pressable>
      )}
    </Pressable>
  );
}

export default function HomeScreen() {
  const today = todayStr();

  const meQuery = useMe();
  const foodQuery = useFoodLogsForDate(today);
  const weekQuery = useWeeklySummary();
  const me = meQuery.data;
  const foodLogs = foodQuery.data;
  const weeklySummary = weekQuery.data;
  const status = useQueriesStatus(meQuery, foodQuery, weekQuery);
  const { data: habits } = useHabits();
  const { data: habitSummary } = useHabitSummary();
  const todayDone = habitSummary?.todayDone;
  const maxStreak = habitSummary?.maxStreak ?? 0;

  const eaten = foodLogs?.totals.calories ?? 0;
  const proteinG = foodLogs?.totals.proteinG ?? 0;
  const carbsG = foodLogs?.totals.carbsG ?? 0;
  const fatG = foodLogs?.totals.fatG ?? 0;
  // The day's budget: the goal plus earnback and rollover, if switched on
  const budget = foodLogs?.budget;
  const calorieGoal = budget?.total ?? me?.calorieGoal ?? 2000;
  const activeGoal = me?.activeMinutesGoal ?? 60;

  const todayActivity = weeklySummary?.days.find((d) => d.date === today);
  const activeMinutes = todayActivity?.activeMinutes ?? 0;
  const burned = Math.round(todayActivity?.caloriesBurned ?? 0);
  const activePct = Math.min(1, activeMinutes / Math.max(activeGoal, 1));

  const habitCount = habits?.length ?? 0;
  const doneCount = todayDone?.size ?? 0;

  // Targets follow the goal focus chosen in onboarding (from the backend)
  const fallback = calcMacros(calorieGoal, me?.goalFocus);
  const proteinGoal = foodLogs?.targets.proteinG ?? fallback.proteinG;
  const carbsGoal = foodLogs?.targets.carbsG ?? fallback.carbsG;
  const fatGoal = foodLogs?.targets.fatG ?? fallback.fatG;

  const macros = [
    { label: 'Protein', val: Math.round(proteinG), goal: proteinGoal, color: Colors.blue },
    { label: 'Carbs', val: Math.round(carbsG), goal: carbsGoal, color: Colors.orange },
    { label: 'Fat', val: Math.round(fatG), goal: fatGoal, color: Colors.teal },
  ];

  const MEAL_ORDER = ['breakfast', 'lunch', 'snack', 'dinner'];
  const mealGroups = useMemo(() => {
    const logs = foodLogs?.logs ?? [];
    const map = new Map<string, { names: string[]; kcal: number }>();
    for (const log of logs) {
      const key = log.mealType.toLowerCase();
      if (!map.has(key)) map.set(key, { names: [], kcal: 0 });
      const g = map.get(key)!;
      g.names.push(log.name);
      g.kcal += log.calories;
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => {
        const ai = MEAL_ORDER.indexOf(a), bi = MEAL_ORDER.indexOf(b);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      })
      .slice(0, 3)
      .map(([type, data]) => ({
        meal: type.charAt(0).toUpperCase() + type.slice(1),
        detail: data.names.join(', '),
        kcal: Math.round(data.kcal),
      }));
  }, [foodLogs]);

  const { refreshing, onRefresh } = usePullToRefresh([
    ['me'],
    ['food-logs', today],
    ['activity-week'],
    ['habits'],
    ['habit-streaks'],
    ['ai-nudge'],
    ['workout-plan'],
  ]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.dark }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 110 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.orange} />
        }
      >
        {/* Greeting */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingTop: 6 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, color: Colors.muted, fontFamily: 'DMSans-Regular' }}>
              {greeting()},
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 28, fontFamily: 'DMSans-Bold', color: Colors.text, letterSpacing: -0.5, lineHeight: 34 }}>
              {me?.displayName ?? '…'} 👊
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <InboxBell />
            <Pressable
              onPress={() => router.push('/(tabs)/profile')}
              accessibilityRole="button"
              accessibilityLabel="Profile"
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              {me?.avatarUrl ? (
                <Avatar name={me.displayName} url={me.avatarUrl} size={40} ring={`${Colors.orange}40`} />
              ) : (
                <View style={{
                  width: 40, height: 40, borderRadius: 20,
                  backgroundColor: `${Colors.orange}20`,
                  borderWidth: 1.5, borderColor: `${Colors.orange}40`,
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  <Text style={{ fontSize: 18 }}>👤</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>

        {/* AI Nudge */}
        <NudgeCard />

        {status.isError && !status.isBlocked && <ErrorNotice compact onRetry={status.retry} />}
        {status.isBlocked ? (
          <ErrorNotice what="your day" onRetry={status.retry} />
        ) : status.isLoading ? (
          <ScreenSkeleton />
        ) : (
        <>
        {/* Hero calorie card */}
        <View style={{ backgroundColor: Colors.surface, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, padding: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <Text style={{ fontSize: 12, fontFamily: 'DMSans-Medium', color: Colors.muted, textTransform: 'uppercase', letterSpacing: 0.8 }}>
              Calories today
            </Text>
            <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/food')}>
              <Text style={{ fontSize: 13, fontFamily: 'DMSans-Medium', color: Colors.orange }}>Log food →</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <CalorieRing eaten={eaten} goal={calorieGoal} />
            <View style={{ flex: 1, gap: 12 }}>
              {[
                {
                  // "Budget" once earnback or rollover adds to the goal
                  label: budget && budget.total !== budget.goal ? 'Budget' : 'Goal',
                  val: calorieGoal.toLocaleString(),
                  color: Colors.muted,
                },
                { label: 'Eaten', val: Math.round(eaten).toLocaleString(), color: Colors.text },
                { label: 'Burned', val: burned.toLocaleString(), color: Colors.teal },
              ].map((row) => (
                <View key={row.label}>
                  <Text style={{ fontSize: 11, color: Colors.muted, letterSpacing: 0.7, textTransform: 'uppercase', fontFamily: 'DMSans-Medium', marginBottom: 1 }}>
                    {row.label}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3 }}>
                    <Text style={{ fontSize: 18, fontFamily: 'JetBrainsMono-Regular', color: row.color }}>{row.val}</Text>
                    <Text style={{ fontSize: 11, color: Colors.muted, fontFamily: 'DMSans-Regular' }}>kcal</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Macro row */}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {macros.map((m) => (
            <View key={m.label} style={{
              flex: 1, backgroundColor: Colors.surface, borderRadius: 16,
              borderWidth: 1, borderColor: Colors.border, padding: 14,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2, marginBottom: 2 }}>
                <Text style={{ fontSize: 22, fontFamily: 'JetBrainsMono-Regular', color: m.color, lineHeight: 26 }}>{m.val}</Text>
                <Text style={{ fontSize: 11, color: m.color, fontFamily: 'DMSans-Regular' }}>g</Text>
              </View>
              <Text style={{ fontSize: 12, fontFamily: 'DMSans-Medium', color: Colors.muted, textTransform: 'uppercase', letterSpacing: 0.8 }}>
                {m.label}
              </Text>
              <MacroBar value={m.val} goal={m.goal} color={m.color} />
              <Text style={{ fontSize: 10, color: `${Colors.muted}80`, fontFamily: 'DMSans-Regular', marginTop: 4 }}>
                {m.goal}g goal
              </Text>
            </View>
          ))}
        </View>

        {/* Stats bento */}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable accessibilityRole="button"
            onPress={() => router.push('/(tabs)/activity')}
            style={({ pressed }) => ({
              flex: 1, backgroundColor: Colors.surface, borderRadius: 20,
              borderWidth: 1, borderColor: Colors.border, padding: 16,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Text style={{ fontSize: 11, color: Colors.muted, textTransform: 'uppercase', letterSpacing: 0.7, fontFamily: 'DMSans-Medium', marginBottom: 6 }}>
              Active mins
            </Text>
            <Text style={{ fontSize: 32, fontFamily: 'JetBrainsMono-Regular', color: Colors.text, lineHeight: 38, marginBottom: 6 }}>
              {activeMinutes}
            </Text>
            <Svg width="100%" height={5} viewBox="0 0 100 5" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id="actGrad" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0%" stopColor={Colors.orange} />
                  <Stop offset="100%" stopColor="#FF8C5A" />
                </LinearGradient>
              </Defs>
              <Rect x={0} y={0} width={100} height={5} fill={Colors.surface2} rx={2.5} />
              <Rect x={0} y={0} width={activePct * 100} height={5} fill="url(#actGrad)" rx={2.5} />
            </Svg>
            <Text style={{ fontSize: 11, color: Colors.muted, fontFamily: 'DMSans-Regular', marginTop: 4 }}>Goal: {activeGoal} min</Text>
          </Pressable>

          <Pressable accessibilityRole="button"
            onPress={() => router.push('/(tabs)/habits')}
            style={({ pressed }) => ({
              flex: 1, backgroundColor: Colors.surface, borderRadius: 20,
              borderWidth: 1, borderColor: Colors.border, padding: 16,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Text style={{ fontSize: 11, color: Colors.muted, textTransform: 'uppercase', letterSpacing: 0.7, fontFamily: 'DMSans-Medium', marginBottom: 6 }}>
              Habits
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 1, marginBottom: 8 }}>
              <Text style={{ fontSize: 32, fontFamily: 'JetBrainsMono-Regular', color: Colors.text, lineHeight: 38 }}>{doneCount}</Text>
              <Text style={{ fontSize: 18, fontFamily: 'JetBrainsMono-Regular', color: Colors.muted }}>/{habitCount}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {Array.from({ length: Math.min(habitCount, 4) }, (_, i) => (
                <View key={i} style={{
                  width: 10, height: 10, borderRadius: 5,
                  backgroundColor: i < doneCount ? Colors.teal : Colors.surface3,
                }} />
              ))}
            </View>
            <Text style={{ fontSize: 11, color: Colors.teal, fontFamily: 'DMSans-Regular', marginTop: 4 }}>
              {maxStreak > 0 ? `${maxStreak} day streak 🔥` : 'Start your streak!'}
            </Text>
          </Pressable>
        </View>

        {/* Today's session from the workout plan */}
        <TodayWorkoutCard />

        {/* Meals preview */}
        <View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <Text style={{ fontSize: 12, fontFamily: 'DMSans-Medium', color: Colors.muted, textTransform: 'uppercase', letterSpacing: 0.8 }}>
              Today's meals
            </Text>
            <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/food')}>
              <Text style={{ fontSize: 13, color: Colors.orange, fontFamily: 'DMSans-Medium' }}>See all →</Text>
            </Pressable>
          </View>
          <View style={{ gap: 8 }}>
            {mealGroups.map((m) => (
              <Pressable accessibilityRole="button"
                key={m.meal}
                onPress={() => router.push('/(tabs)/food')}
                style={({ pressed }) => ({
                  backgroundColor: pressed ? Colors.surface2 : Colors.surface,
                  borderRadius: 14, borderWidth: 1, borderColor: Colors.border,
                  paddingHorizontal: 16, paddingVertical: 12,
                  flexDirection: 'row', alignItems: 'center', gap: 12,
                })}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontFamily: 'DMSans-Bold', color: Colors.text }}>{m.meal}</Text>
                  <Text style={{ fontSize: 12, color: Colors.muted, fontFamily: 'DMSans-Regular', marginTop: 2 }} numberOfLines={1}>{m.detail}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 16, fontFamily: 'JetBrainsMono-Regular', color: Colors.text }}>{m.kcal}</Text>
                  <Text style={{ fontSize: 10, color: Colors.muted, fontFamily: 'DMSans-Regular' }}>kcal</Text>
                </View>
                <Svg width={8} height={14} viewBox="0 0 8 14">
                  <Path d="M1 1l6 6-6 6" stroke={Colors.muted} strokeWidth="1.8" strokeLinecap="round" fill="none" />
                </Svg>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button"
              onPress={() => router.push('/(tabs)/food')}
              style={({ pressed }) => ({
                backgroundColor: 'transparent', borderRadius: 14,
                borderWidth: 1, borderColor: Colors.border, borderStyle: 'dashed',
                paddingHorizontal: 16, paddingVertical: 12,
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                gap: 8, opacity: pressed ? 0.7 : 1,
              })}
            >
              <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                <Line x1="12" y1="5" x2="12" y2="19" stroke={Colors.orange} strokeWidth="2" strokeLinecap="round" />
                <Line x1="5" y1="12" x2="19" y2="12" stroke={Colors.orange} strokeWidth="2" strokeLinecap="round" />
              </Svg>
              <Text style={{ fontSize: 14, color: Colors.orange, fontFamily: 'DMSans-Medium' }}>Log a meal</Text>
            </Pressable>
          </View>
        </View>
        </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
