import { describe, expect, it } from 'vitest';

import { exceedsCategoryLimits } from '../src/features.ts';

describe('exceedsCategoryLimits', () => {
  const caps = { maxDailyCategories: 3, maxWeeklyCategories: 1 };

  it('rejects a list over its cap', () => {
    expect(exceedsCategoryLimits({ dailyCategories: ['a', 'b', 'c', 'd'] }, caps)).toBe(true);
    expect(exceedsCategoryLimits({ weeklyCategories: ['a', 'b'] }, caps)).toBe(true);
    expect(exceedsCategoryLimits({ dailyCategories: ['a', 'b', 'c'] }, caps)).toBe(false);
  });

  it('checks only the lists in the patch, so other changes save after a downgrade', () => {
    expect(exceedsCategoryLimits({}, caps)).toBe(false);
    expect(exceedsCategoryLimits({ weeklyCategories: [] }, caps)).toBe(false);
  });
});
