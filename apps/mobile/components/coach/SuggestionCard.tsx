import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Colors } from '@/constants/colors';
import { useDecideSuggestion, type ChangeLine, type CoachSuggestion } from '@/hooks/useAICoach';
import { acceptLabel, decidedText } from '@/lib/coachSuggestions';
import { notify } from '@/lib/confirm';

const MARK = { add: '+', remove: '−', change: '•' } as const;
const SPOKEN = { add: 'Add', remove: 'Remove', change: 'Change' } as const;

function Line({ line }: { line: ChangeLine }) {
  const color = line.op === 'add' ? Colors.teal : line.op === 'remove' ? Colors.muted : Colors.text;
  return (
    <View accessible accessibilityLabel={`${SPOKEN[line.op]}: ${line.text}`} style={{ flexDirection: 'row', gap: 8 }}>
      <Text style={{ color, fontFamily: 'JetBrainsMono-Regular', fontSize: 13, lineHeight: 19, width: 10 }}>{MARK[line.op]}</Text>
      <Text style={{ flex: 1, color, fontFamily: 'DMSans-Regular', fontSize: 14, lineHeight: 19, textDecorationLine: line.op === 'remove' ? 'line-through' : 'none' }}>
        {line.text}
      </Text>
    </View>
  );
}

/** A change the coach offers, under its reply. Nothing changes until it's accepted. */
export function SuggestionCard({ suggestion: s }: { suggestion: CoachSuggestion }) {
  const { mutateAsync, isPending, data } = useDecideSuggestion();
  // The answer shows at once, before the chat reloads
  const status = s.status === 'open' && data ? data.status : s.status;
  const open = status === 'open';
  const accepted = status === 'accepted';

  async function decide(accept: boolean) {
    try {
      await mutateAsync({ id: s.id, accept });
      if (accept) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      notify(
        accept ? "Couldn't make that change" : "Couldn't save your answer",
        err?.response?.data?.message?.toString() ?? 'Check your connection and try again.',
      );
    }
  }

  return (
    <View
      style={{
        marginLeft: 36,
        marginBottom: 12,
        backgroundColor: open ? `${Colors.orange}12` : Colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: open ? `${Colors.orange}40` : Colors.border,
        padding: 14,
        gap: 10,
      }}
    >
      <Text style={{ color: Colors.text, fontFamily: 'DMSans-Bold', fontSize: 15 }}>{s.title}</Text>
      {s.changes.map((g) => (
        <View key={g.label} style={{ gap: 4, opacity: open || accepted ? 1 : 0.6 }}>
          {!!g.label && (
            <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Bold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8 }}>{g.label}</Text>
          )}
          {g.lines.map((line, i) => <Line key={i} line={line} />)}
        </View>
      ))}
      {open && !!s.reason && (
        <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Regular', fontSize: 13, lineHeight: 18 }}>{s.reason}</Text>
      )}
      {open ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            onPress={() => decide(true)}
            disabled={isPending}
            accessibilityRole="button"
            style={({ pressed }) => ({ flex: 1, backgroundColor: Colors.orange, borderRadius: 999, paddingVertical: 11, alignItems: 'center', opacity: isPending ? 0.5 : pressed ? 0.85 : 1 })}
          >
            <Text style={{ color: '#fff', fontFamily: 'DMSans-Bold', fontSize: 14 }}>{acceptLabel(s)}</Text>
          </Pressable>
          <Pressable
            onPress={() => decide(false)}
            disabled={isPending}
            accessibilityRole="button"
            style={({ pressed }) => ({ paddingHorizontal: 18, borderRadius: 999, paddingVertical: 11, alignItems: 'center', backgroundColor: Colors.surface2, opacity: isPending ? 0.5 : pressed ? 0.7 : 1 })}
          >
            <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Bold', fontSize: 14 }}>No thanks</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Text accessibilityLiveRegion="polite" style={{ flex: 1, color: accepted ? Colors.teal : Colors.muted, fontFamily: 'DMSans-Medium', fontSize: 13, lineHeight: 18 }}>
            {decidedText({ ...s, status })}
          </Text>
          {accepted && (
            <Pressable onPress={() => router.push(s.kind === 'plan' ? '/plan' : '/(tabs)/habits')} accessibilityRole="button" hitSlop={10}>
              <Text style={{ color: Colors.orange, fontFamily: 'DMSans-Bold', fontSize: 13 }}>{s.kind === 'plan' ? 'See plan' : 'See habits'}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}
