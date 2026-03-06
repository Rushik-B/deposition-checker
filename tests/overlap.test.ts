import { describe, expect, it } from 'vitest';

import { computeTopicOverlap, jaccard } from '@/lib/utils/overlap';

describe('overlap utilities', () => {
  it('computes jaccard identity, disjoint, and partial cases', () => {
    expect(jaccard(['home', 'pizza'], ['home', 'pizza'])).toBe(1);
    expect(jaccard(['home'], ['warehouse'])).toBe(0);
    expect(jaccard(['home', 'pizza'], ['home', 'groceries'])).toBeCloseTo(1 / 3, 3);
  });

  it('gives higher topic overlap to aligned claims than unrelated claims', () => {
    const aligned = computeTopicOverlap(
      {
        topic: 'whereabouts',
        entities: ['Marcus Webb'],
        keywords: ['home', 'evening', 'pizza'],
        claimText: 'I was at home all evening.',
      },
      {
        topic: 'whereabouts',
        entities: ['Marcus Webb'],
        keywords: ['groceries', 'evening', 'home'],
        claimText: 'I went out briefly for groceries.',
      },
    );

    const unrelated = computeTopicOverlap(
      {
        topic: 'whereabouts',
        entities: ['Marcus Webb'],
        keywords: ['home', 'evening', 'pizza'],
        claimText: 'I was at home all evening.',
      },
      {
        topic: 'vehicle ownership',
        entities: ['Honda Civic'],
        keywords: ['car', 'sold'],
        claimText: 'I sold the Honda Civic in January.',
      },
    );

    expect(aligned).toBeGreaterThan(unrelated);
  });
});
