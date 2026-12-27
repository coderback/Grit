import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, Pressable, TextInput, ScrollView,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useAIMessages, useStreamMessage, type CoachSuggestion } from '@/hooks/useAICoach';
import { useEnsureAiConsent } from '@/hooks/useAiConsent';
import { useMe } from '@/hooks/useMe';
import { ErrorNotice } from '@/components/ui/QueryStatus';
import { ChatBubble } from '@/components/coach/ChatBubble';
import { SuggestionCard } from '@/components/coach/SuggestionCard';
import { Colors } from '@/constants/colors';

interface LocalMessage {
  id: string;
  /** note: what the coach just took down to remember */
  role: 'user' | 'assistant' | 'note';
  content: string;
  suggestions?: CoachSuggestion[];
}

export default function CoachScreen() {
  const { data: history, isLoading: historyLoading, isError: historyError, refetch: refetchHistory } = useAIMessages();
  const { sendMessage, isStreaming } = useStreamMessage();

  const [input, setInput] = useState('');
  const [localMessages, setLocalMessages] = useState<LocalMessage[]>([]);
  const [streamingContent, setStreamingContent] = useState('');
  const scrollRef = useRef<ScrollView>(null);
  const pendingNote = useRef<string | null>(null);
  const pendingSuggestions = useRef<CoachSuggestion[]>([]);
  // How each suggestion stands now, from the server: accepting one can replace or outdate others
  const latest = new Map(history?.flatMap((m) => m.suggestions ?? []).map((s) => [s.id, s]));
  const ensureAiConsent = useEnsureAiConsent();
  const { data: me } = useMe();

  // Ask before the first chat; without permission there's nothing to show here
  const asked = useRef(false);
  useEffect(() => {
    if (!me || me.aiConsentAt || asked.current) return;
    asked.current = true;
    ensureAiConsent().then((ok) => {
      if (ok) return;
      if (router.canGoBack()) router.back();
      else router.replace('/(tabs)/');
    });
  }, [me, ensureAiConsent]);

  // Sync history into local messages once loaded
  useEffect(() => {
    if (history && localMessages.length === 0) {
      setLocalMessages(history.map((m) => ({ id: m.id, role: m.role, content: m.content, suggestions: m.suggestions })));
    }
  }, [history]);

  function scrollToBottom() {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || isStreaming) return;
    if (!(await ensureAiConsent())) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInput('');

    const userMsg: LocalMessage = { id: `local-u-${Date.now()}`, role: 'user', content: text };
    setLocalMessages((prev) => [...prev, userMsg]);
    setStreamingContent('');
    scrollToBottom();

    await sendMessage(
      text,
      (chunk) => {
        setStreamingContent((prev) => prev + chunk);
        scrollToBottom();
      },
      () => {
        // Any note the coach took shows under its reply
        const note = pendingNote.current;
        pendingNote.current = null;
        const suggestions = pendingSuggestions.current;
        pendingSuggestions.current = [];
        setStreamingContent((prev) => {
          const now = Date.now();
          setLocalMessages((msgs) => [
            ...msgs,
            ...(prev ? [{ id: `local-a-${now}`, role: 'assistant' as const, content: prev, suggestions }] : []),
            ...(note ? [{ id: `local-n-${now}`, role: 'note' as const, content: note }] : []),
          ]);
          return '';
        });
        scrollToBottom();
      },
      (err) => {
        setLocalMessages((msgs) => [
          ...msgs,
          { id: `local-err-${Date.now()}`, role: 'assistant', content: `Sorry, something went wrong: ${err}` },
        ]);
      },
      (items) => {
        pendingNote.current = items.join(' · ');
      },
      (items) => {
        pendingSuggestions.current = items;
      },
    );
  }

  const displayMessages = localMessages;
  const showStreaming = isStreaming && streamingContent.length > 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.dark }} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        {/* Header */}
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 20,
          paddingVertical: 14,
          borderBottomWidth: 1,
          borderBottomColor: Colors.border,
          gap: 12,
        }}>
          <Pressable accessibilityLabel="Back" accessibilityRole="button" onPress={() => router.back()} hitSlop={12}>
            <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Medium', fontSize: 15 }}>
              ←
            </Text>
          </Pressable>
          <View style={{
            width: 34, height: 34, borderRadius: 17,
            backgroundColor: Colors.orange,
            alignItems: 'center', justifyContent: 'center',
          }}>
            <Text style={{ fontSize: 18 }}>🤖</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: Colors.text, fontFamily: 'DMSans-Bold', fontSize: 16 }}>
              GRIT Coach
            </Text>
            <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Regular', fontSize: 12 }}>
              AI coach · 10 messages / day
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/settings/coach-memory')}
            accessibilityRole="button"
            accessibilityLabel="What your coach remembers"
            hitSlop={8}
            style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ fontSize: 16 }}>🧠</Text>
          </Pressable>
        </View>

        {/* Messages */}
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
          onContentSizeChange={scrollToBottom}
          keyboardDismissMode="on-drag"
        >
          {historyLoading && displayMessages.length === 0 ? (
            <ActivityIndicator color={Colors.orange} style={{ marginTop: 40 }} />
          ) : historyError && displayMessages.length === 0 ? (
            // Don't greet as if the chat were new when the history just failed to load
            <View style={{ marginTop: 24 }}>
              <ErrorNotice what="your chat" onRetry={() => refetchHistory()} />
            </View>
          ) : displayMessages.length === 0 && !historyLoading ? (
            <View style={{ alignItems: 'center', marginTop: 60, gap: 12 }}>
              <Text style={{ fontSize: 40 }}>🤖</Text>
              <Text style={{ color: Colors.text, fontFamily: 'DMSans-Bold', fontSize: 18 }}>
                Hey, I'm GRIT's AI coach
              </Text>
              <Text style={{
                color: Colors.muted, fontFamily: 'DMSans-Regular',
                fontSize: 14, textAlign: 'center', lineHeight: 22,
              }}>
                Ask me anything about your nutrition, activity, or habits. I can see your logs, and suggest changes to your workout plan and habits for you to accept. I'm an AI, not a doctor or dietitian, so I can make mistakes.
              </Text>
            </View>
          ) : (
            displayMessages.map((msg) =>
              msg.role === 'note' ? (
                <Pressable
                  key={msg.id}
                  onPress={() => router.push('/settings/coach-memory')}
                  accessibilityRole="button"
                  accessibilityLabel={`Coach noted: ${msg.content}. Manage what your coach remembers`}
                  style={{ alignSelf: 'center', marginBottom: 12, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: Colors.surface2, maxWidth: '90%' }}
                >
                  <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Medium', fontSize: 12, textAlign: 'center' }}>
                    🧠 Noted: {msg.content}
                  </Text>
                </Pressable>
              ) : (
                <React.Fragment key={msg.id}>
                  <ChatBubble message={{ ...msg, role: msg.role }} />
                  {msg.suggestions?.map((s) => <SuggestionCard key={s.id} suggestion={latest.get(s.id) ?? s} />)}
                </React.Fragment>
              ),
            )
          )}

          {/* Live streaming bubble */}
          {showStreaming && (
            <ChatBubble
              message={{ id: 'streaming', role: 'assistant', content: streamingContent }}
            />
          )}

          {/* Typing indicator when waiting for first chunk */}
          {isStreaming && !showStreaming && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <View style={{
                width: 28, height: 28, borderRadius: 14,
                backgroundColor: Colors.orange,
                alignItems: 'center', justifyContent: 'center',
              }}>
                <Text style={{ fontSize: 14 }}>🤖</Text>
              </View>
              <View style={{
                backgroundColor: Colors.surface,
                borderRadius: 18,
                borderBottomLeftRadius: 4,
                paddingHorizontal: 16,
                paddingVertical: 12,
                flexDirection: 'row',
                gap: 4,
              }}>
                {[0, 1, 2].map((i) => (
                  <View
                    key={i}
                    style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.muted }}
                  />
                ))}
              </View>
            </View>
          )}
        </ScrollView>

        {/* Input */}
        <View style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          paddingHorizontal: 16,
          paddingVertical: 12,
          paddingBottom: Platform.OS === 'ios' ? 20 : 12,
          borderTopWidth: 1,
          borderTopColor: Colors.border,
          gap: 10,
        }}>
          <TextInput
            style={{
              flex: 1,
              backgroundColor: Colors.surface,
              borderRadius: 22,
              paddingHorizontal: 16,
              paddingVertical: 10,
              color: Colors.text,
              fontFamily: 'DMSans-Regular',
              fontSize: 15,
              maxHeight: 120,
              borderWidth: 1.5,
              borderColor: Colors.border,
            }}
            placeholder="Ask your coach..."
            placeholderTextColor={Colors.muted}
            value={input}
            onChangeText={setInput}
            multiline
            returnKeyType="send"
            onSubmitEditing={handleSend}
            blurOnSubmit={false}
            editable={!isStreaming}
          />
          <Pressable accessibilityLabel="Send message" accessibilityRole="button"
            onPress={handleSend}
            disabled={!input.trim() || isStreaming}
            style={({ pressed }) => ({
              opacity: !input.trim() || isStreaming ? 0.4 : pressed ? 0.7 : 1,
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: Colors.orange,
              alignItems: 'center',
              justifyContent: 'center',
            })}
          >
            <Text style={{ fontSize: 18 }}>↑</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
