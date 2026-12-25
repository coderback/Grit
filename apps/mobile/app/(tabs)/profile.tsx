import React, { useRef, useCallback, useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Linking,
  RefreshControl,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import BottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { SheetTextInput, sheetKeyboardProps } from '../../components/ui/SheetTextInput';
import { Colors } from '../../constants/colors';
import { useHideTabBar } from '../../stores/uiStore';
import { usePullToRefresh } from '../../hooks/usePullToRefresh';
import { signOut } from '../../lib/session';
import { useAuthStore } from '../../stores/authStore';
import { useMe, useUpdateMe, type Me } from '../../hooks/useMe';
import { ErrorNotice, useQueriesStatus } from '../../components/ui/QueryStatus';
import { ScreenSkeleton } from '../../components/ui/Skeleton';
import { kgToUnit, unitToKg } from '../../lib/units';
import { confirmAction, notify } from '../../lib/confirm';
import Constants from 'expo-constants';
import { Avatar } from '../../components/ui/Avatar';
import { pickAndUploadAvatar, removeAvatarFile } from '../../lib/avatar';
import { useHabitSummary } from '../../hooks/useHabits';
import { useWeeklySummary } from '../../hooks/useActivityLog';

type BackendUser = Me;

function labelCase(s: string | null | undefined) {
  if (!s) return '—';
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function EditSheet({ user, onClose }: { user: BackendUser; onClose: () => void }) {
  const unit = user.weightUnit;
  const [displayName, setDisplayName] = useState(user.displayName ?? '');
  const [weight, setWeight] = useState(user.weightKg ? String(kgToUnit(user.weightKg, unit)) : '');

  useEffect(() => {
    setDisplayName(user.displayName ?? '');
    setWeight(user.weightKg ? String(kgToUnit(user.weightKg, unit)) : '');
  }, [user, unit]);

  const { mutate: save, isPending } = useUpdateMe();

  const wt = parseFloat(weight);
  const weightKg = !isNaN(wt) ? unitToKg(wt, unit) : null;
  const weightError = weight.trim() && (weightKg === null || weightKg < 20 || weightKg > 400) ? 'Enter a realistic weight.' : null;
  const nameError = !displayName.trim() ? 'Enter a name.' : null;

  const authUserId = useAuthStore((s) => s.user?.id);
  function removePhoto() {
    save(
      { avatarUrl: null },
      {
        onSuccess: () => { if (authUserId) removeAvatarFile(authUserId).catch(() => {}); },
        onError: () => notify("Couldn't remove your photo", 'Check your connection and try again.'),
      },
    );
  }

  function handleSave() {
    if (weightError || nameError) return;
    save(
      { displayName: displayName.trim(), ...(weightKg !== null ? { weightKg } : {}) },
      {
        onSuccess: onClose,
        onError: (err: any) => notify('Could not save', err?.response?.data?.message?.toString() ?? err.message),
      },
    );
  }

  const inputStyle = {
    backgroundColor: Colors.surface2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: Colors.text,
    fontFamily: 'DMSans-Regular',
    fontSize: 16,
  };
  const labelStyle = { color: Colors.muted, fontFamily: 'DMSans-Bold', fontSize: 12, textTransform: 'uppercase' as const, letterSpacing: 0.8 };
  const errorStyle = { color: Colors.error, fontFamily: 'DMSans-Regular', fontSize: 12 };

  return (
    <BottomSheetScrollView contentContainerStyle={{ padding: 20, gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <Text style={{ color: Colors.text, fontFamily: 'DMSans-Bold', fontSize: 18 }}>Edit Profile</Text>
        <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={{ color: Colors.muted, fontSize: 20 }}>✕</Text>
        </Pressable>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={labelStyle}>Display Name</Text>
        <SheetTextInput value={displayName} onChangeText={setDisplayName} placeholder="Your name" placeholderTextColor={Colors.muted} autoCapitalize="words" style={inputStyle} accessibilityLabel="Display name" />
        {!!nameError && <Text style={errorStyle}>{nameError}</Text>}
      </View>
      <View style={{ gap: 8 }}>
        <Text style={labelStyle}>Today's weight ({unit})</Text>
        <SheetTextInput value={weight} onChangeText={setWeight} placeholder={unit === 'lb' ? '165' : '75'} placeholderTextColor={Colors.muted} keyboardType="decimal-pad" style={inputStyle} accessibilityLabel="Weight" />
        {!!weightError && <Text style={errorStyle}>{weightError}</Text>}
      </View>
      <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Regular', fontSize: 12, marginTop: -8 }}>
        Calorie and macro goals are in Goals & Targets. Tap your photo to change it.
      </Text>
      {!!user.avatarUrl && (
        <Pressable onPress={removePhoto} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start' }}>
          <Text style={{ color: Colors.error, fontFamily: 'DMSans-Bold', fontSize: 14 }}>Remove photo</Text>
        </Pressable>
      )}
      <Pressable
        onPress={handleSave}
        disabled={isPending || !!weightError || !!nameError}
        accessibilityRole="button"
        style={({ pressed }) => ({
          backgroundColor: Colors.orange,
          borderRadius: 999,
          paddingVertical: 16,
          alignItems: 'center',
          opacity: isPending || weightError || nameError ? 0.6 : pressed ? 0.85 : 1,
          flexDirection: 'row',
          justifyContent: 'center',
          gap: 8,
          marginTop: 4,
        })}
      >
        {isPending && <ActivityIndicator size="small" color="#fff" />}
        <Text style={{ color: '#fff', fontFamily: 'DMSans-Bold', fontSize: 16 }}>{isPending ? 'Saving…' : 'Save'}</Text>
      </Pressable>
    </BottomSheetScrollView>
  );
}

const SETTINGS_ROWS = [
  { icon: '🎯', color: 'orange' as const, label: 'Goals & Targets', sub: 'Calories, macros and weight goal', href: '/settings/goals' as const },
  { icon: '🏋️', color: 'teal' as const, label: 'Workout Plan', sub: 'Your weekly plan from the coach', href: '/plan' as const },
  { icon: '📚', color: 'blue' as const, label: 'Exercise library', sub: 'How to do 800+ exercises', href: '/exercises' as const },
  { icon: '💪', color: 'orange' as const, label: 'Strength levels', sub: 'Your big lifts next to people who compete', href: '/strength-levels' as const },
  { icon: '👥', color: 'orange' as const, label: 'Friends', sub: 'Find people, requests and followers', href: '/friends' as const },
  { icon: '🔒', color: 'blue' as const, label: 'Privacy', sub: 'Private account and blocked people', href: '/settings/privacy' as const },
  { icon: '❤️', color: 'error' as const, label: Platform.OS === 'android' ? 'Health Connect' : Platform.OS === 'ios' ? 'Apple Health' : 'Health data', sub: 'Sync workouts, steps, sleep and weight', href: '/settings/health' as const },
  { icon: '🧠', color: 'teal' as const, label: 'What your coach knows', sub: 'Notes from your chats', href: '/settings/coach-memory' as const },
  { icon: '✨', color: 'orange' as const, label: 'Foods GRIT knows', sub: 'Portions learned from Smart log', href: '/settings/foods' as const },
  { icon: '📖', color: 'blue' as const, label: 'Food data sources', sub: 'Where nutrition data comes from', href: '/settings/food-sources' as const },
  { icon: '🔔', color: 'blue' as const, label: 'Notifications', sub: 'Reminders and alerts', href: '/settings/notifications' as const },
  { icon: '👤', color: 'muted' as const, label: 'Account', sub: 'Appearance, units, password, delete account', href: '/settings/account' as const },
  { icon: '📊', color: 'teal' as const, label: 'My Progress', sub: 'Weekly stats', href: '/(tabs)/activity' as const },
  { icon: '💬', color: 'muted' as const, label: 'Help & Feedback', sub: 'Email support', href: null },
];

export default function ProfileScreen() {
  const meQuery = useMe();
  const { data: me, isLoading } = meQuery;
  const status = useQueriesStatus(meQuery);
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);
  const sheetRef = useRef<BottomSheet>(null);
  const [showEdit, setShowEdit] = useState(false);
  useHideTabBar(showEdit);

  useFocusEffect(
    useCallback(() => {
      return () => {
        sheetRef.current?.close();
        setShowEdit(false);
      };
    }, []),
  );

  const email = user?.email ?? '—';
  const initials = me?.displayName
    ? me.displayName.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2)
    : email[0]?.toUpperCase() ?? '?';
  const displayName = isLoading ? '—' : (me?.displayName || 'No name set');

  async function handleLogout() {
    if (!(await confirmAction({ title: 'Log out', message: 'Are you sure you want to log out?', confirmLabel: 'Log out', destructive: true }))) return;
    await signOut();
    clearSession();
  }

  const { mutateAsync: saveMe } = useUpdateMe();
  const [uploading, setUploading] = useState(false);

  async function changePhoto() {
    if (!user) return;
    setUploading(true);
    try {
      const url = await pickAndUploadAvatar(user.id);
      if (url) await saveMe({ avatarUrl: url });
    } catch (err: any) {
      notify("Couldn't update your photo", err?.response?.data?.message?.toString() ?? err?.message ?? 'Try again.');
    } finally {
      setUploading(false);
    }
  }

  function openEdit() {
    setShowEdit(true);
    sheetRef.current?.expand();
  }

  const statChips = [
    { label: 'Goal', value: isLoading ? '—' : String(me?.calorieGoal ?? '—'), unit: 'kcal', color: Colors.orange },
    { label: 'Weight', value: isLoading || !me?.weightKg ? '—' : String(kgToUnit(me.weightKg, me.weightUnit)), unit: me?.weightUnit ?? 'kg', color: Colors.blue },
    { label: 'Phase', value: isLoading ? '—' : labelCase(me?.primaryGoal).split(' ')[0], unit: '', color: Colors.teal },
  ];

  const { data: habitSummary } = useHabitSummary();
  const { refreshing, onRefresh } = usePullToRefresh([['me'], ['habits'], ['habit-streaks'], ['activity-week']]);
  const streak = habitSummary?.maxStreak ?? 0;
  const { data: week } = useWeeklySummary();
  // A day counts as active if any activity was logged
  const weekDots = (week?.days ?? []).map((d) => d.activeMinutes > 0);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: Colors.dark }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 140 }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.orange} />}>

        {status.isError && !status.isBlocked && <ErrorNotice compact onRetry={status.retry} />}
        {status.isBlocked ? (
          <ErrorNotice what="your profile" onRetry={status.retry} />
        ) : status.isLoading ? (
          <ScreenSkeleton />
        ) : (
        <>
        {/* Gradient banner */}
        <View style={{
          borderRadius: 20,
          backgroundColor: Colors.surface,
          borderWidth: 1,
          borderColor: Colors.border,
          padding: 20,
          overflow: 'hidden',
          position: 'relative',
        }}>
          {/* Decorative rings */}
          <View style={{ position: 'absolute', right: -30, top: -30, width: 120, height: 120, borderRadius: 60, borderWidth: 1, borderColor: 'rgba(255,92,43,0.1)' }} />
          <View style={{ position: 'absolute', right: -10, top: -10, width: 80, height: 80, borderRadius: 40, borderWidth: 1, borderColor: 'rgba(255,92,43,0.1)' }} />

          {/* Avatar row */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 20 }}>
            <Pressable
              onPress={changePhoto}
              disabled={uploading}
              accessibilityRole="button"
              accessibilityLabel={me?.avatarUrl ? 'Change profile photo' : 'Add a profile photo'}
              style={{ position: 'relative' }}
            >
              {me?.avatarUrl ? (
                <Avatar name={displayName} url={me.avatarUrl} size={64} ring="rgba(255,92,43,0.4)" />
              ) : (
                <View style={{
                  width: 64, height: 64, borderRadius: 32,
                  backgroundColor: 'rgba(255,92,43,0.15)',
                  borderWidth: 2.5, borderColor: 'rgba(255,92,43,0.4)',
                  alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}>
                  <Text style={{ color: Colors.orange, fontFamily: 'DMSans-Bold', fontSize: 22 }}>{initials}</Text>
                </View>
              )}
              <View style={{ position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: Colors.surface2, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' }}>
                {uploading ? <ActivityIndicator size="small" color={Colors.orange} /> : <Text style={{ fontSize: 11 }}>📷</Text>}
              </View>
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={{ color: Colors.text, fontFamily: 'DMSans-Bold', fontSize: 20, letterSpacing: -0.3 }}>{displayName}</Text>
              <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Regular', fontSize: 13, marginTop: 2 }}>{me?.username ? `@${me.username}` : email}</Text>
              <View style={{ backgroundColor: 'rgba(255,92,43,0.15)', borderWidth: 1, borderColor: 'rgba(255,92,43,0.3)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start', marginTop: 6 }}>
                <Text style={{ fontSize: 11, fontFamily: 'DMSans-Bold', color: Colors.orange }}>{streak > 0 ? `🔥 ${streak} day streak` : 'Start a streak today'}</Text>
              </View>
            </View>
            <Pressable accessibilityRole="button"
              onPress={openEdit}
              style={({ pressed }) => ({
                backgroundColor: Colors.surface2,
                borderRadius: 10,
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderWidth: 1,
                borderColor: Colors.border,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Bold', fontSize: 13 }}>Edit</Text>
            </Pressable>
          </View>

          {/* Stat chips */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {statChips.map(s => (
              <View
                key={s.label}
                style={{
                  flex: 1,
                  backgroundColor: `${s.color}12`,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: `${s.color}30`,
                  paddingVertical: 10,
                  paddingHorizontal: 6,
                  alignItems: 'center',
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2, justifyContent: 'center' }}>
                  {/* Words ("Maintain") are smaller than numbers, to fit narrow phones */}
                  <Text numberOfLines={1} style={{ fontSize: s.unit ? 18 : 15, fontFamily: 'JetBrainsMono-Regular', color: s.color }}>{s.value}</Text>
                  {!!s.unit && <Text style={{ fontSize: 10, color: s.color, fontFamily: 'DMSans-Regular' }}>{s.unit}</Text>}
                </View>
                <Text style={{ fontSize: 10, color: Colors.muted, fontFamily: 'DMSans-Regular', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 2 }}>
                  {s.label}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* This week */}
        <View style={{ backgroundColor: Colors.surface, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, padding: 18 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <Text style={{ fontSize: 15, fontFamily: 'DMSans-Bold', color: Colors.text }}>This week</Text>
            <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/activity')} hitSlop={8}>
              <Text style={{ fontSize: 12, color: Colors.orange, fontFamily: 'DMSans-Bold' }}>Details →</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
              <View key={i} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: weekDots[i] ? Colors.teal : Colors.surface2 }} />
                <Text style={{ fontSize: 10, color: Colors.muted, fontFamily: 'DMSans-Regular' }}>{d}</Text>
              </View>
            ))}
          </View>
        </View>
        </>
        )}
      {/* Settings rows */}
        <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Bold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8, paddingHorizontal: 4 }}>
          Account
        </Text>
        {SETTINGS_ROWS.filter(row => row.href !== '/strength-levels' || me?.edScreen !== 'yes').map(row => (
          <Pressable
            key={row.label}
            onPress={() => (row.href ? router.push(row.href) : Linking.openURL('mailto:support@gritapp.io'))}
            accessibilityRole="button"
            accessibilityLabel={row.label}
            style={({ pressed }) => ({
              backgroundColor: pressed ? Colors.surface3 : Colors.surface,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: Colors.border,
              padding: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
            })}
          >
            <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: `${Colors[row.color]}18`, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Text style={{ fontSize: 20 }}>{row.icon}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: 'DMSans-Bold', color: Colors.text }}>{row.label}</Text>
              {!!row.sub && <Text style={{ fontSize: 12, color: Colors.muted, fontFamily: 'DMSans-Regular', marginTop: 1 }}>{row.sub}</Text>}
            </View>
            <Text style={{ color: Colors.muted, fontSize: 16 }}>›</Text>
          </Pressable>
        ))}

        {/* Log out */}
        <Pressable accessibilityRole="button"
          onPress={handleLogout}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            backgroundColor: pressed ? `${Colors.error}30` : `${Colors.error}18`,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: `${Colors.error}40`,
            paddingVertical: 16,
          })}
        >
          <Text style={{ fontSize: 18 }}>🚪</Text>
          <Text style={{ color: Colors.error, fontFamily: 'DMSans-Bold', fontSize: 16 }}>Log out</Text>
        </Pressable>

        <Text style={{ color: Colors.border, fontFamily: 'DMSans-Regular', fontSize: 12, textAlign: 'center' }}>
          GRIT · v{Constants.expoConfig?.version ?? '1.0.0'}
        </Text>
      </ScrollView>

      <BottomSheet
        ref={sheetRef}
        index={-1}
        snapPoints={['55%']}
        enablePanDownToClose
        onClose={() => setShowEdit(false)}
        {...sheetKeyboardProps}
        backgroundStyle={{ backgroundColor: Colors.surface }}
        handleIndicatorStyle={{ backgroundColor: Colors.muted }}
      >
        {showEdit && me && (
          <EditSheet user={me} onClose={() => { sheetRef.current?.close(); setShowEdit(false); }} />
        )}
      </BottomSheet>
    </SafeAreaView>
  );
}
