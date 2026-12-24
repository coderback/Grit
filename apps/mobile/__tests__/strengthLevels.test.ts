import { levelText, whyNoLevels } from '@/lib/strengthLevels';

describe('strength levels', () => {
  it('says who the comparison is with', () => {
    expect(levelText({ sex: 'M', percentile: 62 })).toBe('Stronger than about 62% of men who compete');
    expect(levelText({ sex: 'F', percentile: 62 })).toBe('Stronger than about 62% of women who compete');
  });

  it('gives no number at the bottom, and a share at the top', () => {
    expect(levelText({ sex: 'M', percentile: 5 })).toBe('Below most men who compete, for now');
    expect(levelText({ sex: 'F', percentile: 99 })).toBe('In the top 1% of women who compete');
  });

  it('explains why there is nothing to compare', () => {
    expect(whyNoLevels({ missing: ['weight', 'dateOfBirth'], outside: null })).toBe('Add your weight and your date of birth to see your levels.');
    expect(whyNoLevels({ missing: [], outside: 'bodyweight' })).toBe('Too few people of your bodyweight compete for a fair comparison.');
    expect(whyNoLevels({ missing: [], outside: null })).toBeNull();
  });
});
