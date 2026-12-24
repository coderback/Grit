import React from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { ScreenHeader, Section, ToggleRow } from '@/components/settings/SettingsUI';
import { ErrorNotice } from '@/components/ui/QueryStatus';
import { useMe, useUpdateMe } from '@/hooks/useMe';
import { useStrengthLevels } from '@/hooks/useStrengthLevels';
import { LIFT_NAMES, levelText, whyNoLevels, type LiftLevel } from '@/lib/strengthLevels';
import { dayLabel, localDateStr } from '@/lib/date';
import { kgToUnit } from '@/lib/units';
import { showToast } from '@/stores/toastStore';

/** The user's squat, bench press and deadlift next to people who compete. Off until they turn it on. */
export default function StrengthLevelsScreen() {
  const { data: me } = useMe();
  const { mutate: save, isPending } = useUpdateMe();
  const { data, isLoading, isError, refetch } = useStrengthLevels();
  const unit = me?.weightUnit ?? 'kg';

  const toggle = (value: boolean) =>
    save({ showStrengthLevels: value }, { onError: () => showToast("Couldn't save that setting.") });

  const why = data && data.enabled ? whyNoLevels(data) : null;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: Colors.dark }}>
      <ScreenHeader title="Strength levels" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 22, paddingBottom: 48 }}>
        {isLoading || (!me && !isError) ? (
          <ActivityIndicator color={Colors.orange} />
        ) : isError || !data || !me ? (
          <ErrorNotice what="your strength levels" onRetry={() => refetch()} />
        ) : !data.available ? (
          <Muted>Strength levels rank lifts by bodyweight, so GRIT doesn't show them with your wellbeing setting. Your records and progress are in each exercise's history.</Muted>
        ) : (
          <>
            <Section footer="Only you see this. People who compete train for it for years, so a low number doesn't mean you're weak. Your own progress matters more.">
              <ToggleRow
                label="Compare with people who compete"
                hint="Squat, bench press and deadlift, next to powerlifters of your bodyweight and age"
                value={me.showStrengthLevels}
                onChange={toggle}
                disabled={isPending}
              />
            </Section>

            {!!why && (
              <Section>
                <Text style={{ color: Colors.text, fontFamily: 'DMSans-Regular', fontSize: 14, lineHeight: 20 }}>{why}</Text>
                {data.missing.includes('weight') && (
                  <Pressable onPress={() => router.push('/settings/goals')} accessibilityRole="button" hitSlop={6}>
                    <Text style={{ color: Colors.orange, fontFamily: 'DMSans-Bold', fontSize: 14 }}>Add your weight</Text>
                  </Pressable>
                )}
              </Section>
            )}

            {data.enabled && data.lifts.map((l) => <Lift key={l.lift} data={l} unit={unit} />)}

            <View style={{ gap: 10, paddingHorizontal: 4 }}>
              <Muted>
                Uses your best estimated one-rep max of the last 90 days, from sets of 10 reps or fewer. Competition lifts are judged for depth and a pause on the bench, so read a level as about right, give or take a few points.
              </Muted>
              <Muted>
                This page uses data from the OpenPowerlifting project: raw, full-power meets of the five years to {data.dataDate}.
              </Muted>
              <Pressable onPress={() => Linking.openURL('https://www.openpowerlifting.org').catch(() => {})} accessibilityRole="link" hitSlop={6}>
                <Text style={{ color: Colors.orange, fontFamily: 'DMSans-Bold', fontSize: 13 }}>openpowerlifting.org ›</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Lift({ data, unit }: { data: LiftLevel; unit: 'kg' | 'lb' }) {
  const { best, levels } = data;
  return (
    <Section title={LIFT_NAMES[data.lift]}>
      {!best ? (
        <Muted>No barbell sets of 10 reps or fewer in the last 90 days.</Muted>
      ) : (
        <>
          {levels.map((l) => (
            <View key={l.sex} style={{ gap: 8 }}>
              <Text style={{ color: Colors.text, fontFamily: 'DMSans-Bold', fontSize: 16 }}>{levelText(l)}</Text>
              <View
                style={{ height: 8, borderRadius: 4, backgroundColor: Colors.surface2, overflow: 'hidden' }}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <View style={{ width: `${l.percentile}%`, height: '100%', borderRadius: 4, backgroundColor: Colors.orange }} />
              </View>
            </View>
          ))}
          <Pressable
            onPress={() => router.push(`/exercise-history/${encodeURIComponent(best.exerciseId)}`)}
            accessibilityRole="button"
            accessibilityHint="Opens this lift's history"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.6 : 1 })}
          >
            <Text style={{ flex: 1, color: Colors.muted, fontFamily: 'DMSans-Regular', fontSize: 13 }}>
              Est. 1RM {kgToUnit(best.e1rm, unit)} {unit} · {dayLabel(best.date, localDateStr())}
            </Text>
            <Text style={{ color: Colors.orange, fontFamily: 'DMSans-Bold', fontSize: 13 }}>Your progress ›</Text>
          </Pressable>
        </>
      )}
    </Section>
  );
}

function Muted({ children }: { children: React.ReactNode }) {
  return <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Regular', fontSize: 13, lineHeight: 19 }}>{children}</Text>;
}
