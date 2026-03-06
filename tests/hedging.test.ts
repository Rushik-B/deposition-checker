import { describe, expect, it } from 'vitest';

import { computeHedgeScore, extractHedges } from '@/lib/utils/hedging';

describe('hedging', () => {
  it('returns the expected weight for known hedge phrases', () => {
    const hedges = extractHedges("I think I might have gone around 7pm.");
    expect(hedges).toEqual(expect.arrayContaining(['i think', 'might have', 'around']));
    expect(computeHedgeScore(hedges)).toBe(0.7);
  });

  it('returns 0 for an empty hedge list', () => {
    expect(computeHedgeScore([])).toBe(0);
  });

  it('returns 0 for unknown hedge phrases', () => {
    expect(computeHedgeScore(['definitely', 'certainly'])).toBe(0);
  });
});
