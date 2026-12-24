import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { StrengthLevels } from '@/lib/strengthLevels';

/** The user's squat, bench press and deadlift next to people who compete. */
export function useStrengthLevels(enabled = true) {
  return useQuery<StrengthLevels>({
    queryKey: ['strength-levels'],
    queryFn: () => api.get('/workouts/strength-levels').then((r) => r.data),
    enabled,
  });
}
