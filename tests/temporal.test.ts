import { describe, expect, it } from 'vitest';

import { computeGapDays, computeTemporalConflict, parseDepositionDate, parseTimeRef } from '@/lib/utils/temporal';

describe('temporal utilities', () => {
  it('parses explicit times and midnight', () => {
    expect(parseTimeRef('10pm')).toBe(22);
    expect(parseTimeRef('midnight')).toBe(24);
    expect(parseTimeRef('7:30')).toBe(19.5);
  });

  it('computes temporal conflict for incompatible time references', () => {
    const conflict = computeTemporalConflict(
      { timeRefs: ['10pm'] },
      { timeRefs: ['midnight'] },
    );

    expect(conflict).toBeCloseTo(2 / 3, 3);
  });

  it('parses deposition dates', () => {
    expect(parseDepositionDate('March 14, 2023')?.toISOString()).toContain('2023-03-14');
  });

  it('computes the gap between deposition dates', () => {
    expect(computeGapDays('2023-03-14', '2023-09-09')).toBe(179);
  });
});
