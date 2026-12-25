import type { Session } from '@supabase/supabase-js';
import { api } from './api';
import { queryClient } from './queryClient';
import { syncOnboardingProfile } from './onboardingProfile';
import { useAuthStore } from '@/stores/authStore';

/**
 * Creates the backend user if there isn't one yet, named from the account
 * where the provider gave a name and from the email otherwise.
 */
export async function createAccount(session: Session | null) {
  const meta = (session?.user.user_metadata ?? {}) as Record<string, unknown>;
  const name = [meta.full_name, meta.name].find((v): v is string => typeof v === 'string' && v.trim() !== '');
  await api.post('/auth/sync', name ? { displayName: name.trim().slice(0, 50) } : {});
}

/**
 * Everything that follows a successful sign-in, by any method: create the
 * backend user and save any onboarding answers given before signing up.
 */
export async function afterSignIn(session: Session | null) {
  await useAuthStore.getState().setOnboardingComplete();
  await createAccount(session);
  // Kept on the device and retried at the next sign-in if this fails
  await syncOnboardingProfile().catch(() => {});
  await refreshMe();
}

/**
 * Loads the finished profile before the app opens. One fetched while the
 * account was being set up may have no age yet, which would wrongly bring up
 * the welcome check.
 */
export async function refreshMe() {
  await queryClient.invalidateQueries({ queryKey: ['me'] });
}
