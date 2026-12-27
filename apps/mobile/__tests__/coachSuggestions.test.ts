import { acceptLabel, decidedText } from '@/lib/coachSuggestions';

const actions = ['add', 'change', 'remove'] as const;

describe('coach suggestion wording', () => {
  it('names the button for what it does', () => {
    expect(acceptLabel({ kind: 'plan', action: 'change' })).toBe('Change my plan');
    expect(actions.map((action) => acceptLabel({ kind: 'habit', action }))).toEqual(['Add habit', 'Change habit', 'Remove habit']);
  });

  it('says how it ended', () => {
    expect(decidedText({ kind: 'plan', action: 'change', status: 'accepted' })).toBe('✓ Your plan is updated');
    expect(actions.map((action) => decidedText({ kind: 'habit', action, status: 'accepted' }))).toEqual([
      '✓ Added to your habits',
      '✓ Your habit is updated',
      '✓ Removed from your habits',
    ]);
    expect(decidedText({ kind: 'plan', action: 'change', status: 'outdated' })).toBe("Your plan has changed since, so this no longer fits");
    expect(decidedText({ kind: 'habit', action: 'add', status: 'dismissed' })).toBe('You said no thanks');
    expect(decidedText({ kind: 'habit', action: 'add', status: 'open' })).toBe('');
  });
});
