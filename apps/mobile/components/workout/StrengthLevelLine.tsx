import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Colors } from '@/constants/colors';
import { Section } from '@/components/settings/SettingsUI';
import { useMe } from '@/hooks/useMe';
import { useStrengthLevels } from '@/hooks/useStrengthLevels';
import { levelText } from '@/lib/strengthLevels';

/** On a lift's history: how it compares, if the user turned that on. Opens the full screen. */
export function StrengthLevelLine({ exerciseId }: { exerciseId: string }) {
  const { data: me } = useMe();
  const { data } = useStrengthLevels(!!me?.showStrengthLevels);
  const lift = data?.lifts.find((l) => l.exerciseIds.includes(exerciseId));
  if (!me?.showStrengthLevels || !lift?.levels.length) return null;
  return (
    <Section title="Strength level">
      <Pressable
        onPress={() => router.push('/strength-levels')}
        accessibilityRole="button"
        accessibilityHint="Opens your strength levels"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.6 : 1 })}
      >
        <View style={{ flex: 1, gap: 4 }}>
          {lift.levels.map((l) => (
            <Text key={l.sex} style={{ color: Colors.text, fontFamily: 'DMSans-Medium', fontSize: 14 }}>
              {levelText(l)}
            </Text>
          ))}
        </View>
        <Text style={{ color: Colors.muted, fontSize: 16 }}>›</Text>
      </Pressable>
    </Section>
  );
}
