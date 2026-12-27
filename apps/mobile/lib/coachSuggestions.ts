import type { CoachSuggestion } from '@/hooks/useAICoach';

type S = Pick<CoachSuggestion, 'kind' | 'action' | 'status'>;

/** The button that makes the change, named for what it does. */
export function acceptLabel({ kind, action }: Pick<S, 'kind' | 'action'>): string {
  if (kind === 'plan') return 'Change my plan';
  return { add: 'Add habit', change: 'Change habit', remove: 'Remove habit' }[action];
}

/** What a card says once its buttons are gone. */
export function decidedText({ kind, action, status }: S): string {
  switch (status) {
    case 'accepted':
      if (kind === 'plan') return '✓ Your plan is updated';
      return { add: '✓ Added to your habits', change: '✓ Your habit is updated', remove: '✓ Removed from your habits' }[action];
    case 'dismissed':
      return 'You said no thanks';
    case 'replaced':
      return 'Replaced by a newer suggestion';
    case 'outdated':
      return `Your ${kind === 'plan' ? 'plan has' : 'habits have'} changed since, so this no longer fits`;
    default:
      return '';
  }
}
