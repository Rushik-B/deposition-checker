import { describe, expect, it } from 'vitest';

import type { CandidatePair, Claim, Classification, ContradictionType } from '@/lib/schemas';
import { BASE_SCORES, scoreContradiction, severityFromConfidence } from '@/lib/pipeline/scorer';

function buildClaim(overrides: Partial<Claim> = {}): Claim {
  return {
    id: 'claim-a',
    depositionId: 'A',
    turnIndex: 0,
    question: 'Where were you?',
    answerExcerpt: 'I was home all evening.',
    claimText: 'I was home all evening.',
    topic: 'whereabouts',
    entities: ['Marcus Webb'],
    timeRefs: [],
    dateRefs: [],
    polarity: 'affirm',
    specificity: 'vague',
    hedges: [],
    selfCorrectionSignals: [],
    keywords: ['home', 'evening'],
    ...overrides,
  };
}

function buildPair(): CandidatePair {
  return {
    claimAId: 'claim-a',
    claimBId: 'claim-b',
    matchReasons: ['shared topic: whereabouts'],
    overlapScore: 0.8,
  };
}

function buildClassification(type: ContradictionType): Classification {
  return {
    pairId: 'claim-a__claim-b',
    type,
    reasoning: 'Test classification.',
    conflictingDimension: 'whereabouts',
    shouldSurface: true,
  };
}

describe('scorer', () => {
  it('uses the configured base score per contradiction type', () => {
    const claimA = buildClaim({ claimText: 'Home.', keywords: ['home'] });
    const claimB = buildClaim({
      id: 'claim-b',
      depositionId: 'B',
      claimText: 'Went out.',
      keywords: ['groceries'],
      entities: ['Marcus Webb'],
      topic: 'whereabouts',
    });

    const direct = scoreContradiction({
      pair: buildPair(),
      classification: buildClassification('DIRECT'),
      claimA,
      claimB,
      depositionDates: { A: null, B: null },
    });

    const inferential = scoreContradiction({
      pair: buildPair(),
      classification: buildClassification('INFERENTIAL'),
      claimA,
      claimB,
      depositionDates: { A: null, B: null },
    });

    const falsePositive = scoreContradiction({
      pair: buildPair(),
      classification: buildClassification('FALSE_POSITIVE'),
      claimA,
      claimB,
      depositionDates: { A: null, B: null },
    });

    expect(direct.scoreBreakdown.base).toBe(BASE_SCORES.DIRECT);
    expect(inferential.scoreBreakdown.base).toBe(BASE_SCORES.INFERENTIAL);
    expect(falsePositive.scoreBreakdown.base).toBe(BASE_SCORES.FALSE_POSITIVE);
    expect(direct.confidence).toBeGreaterThan(inferential.confidence);
    expect(inferential.confidence).toBeGreaterThan(falsePositive.confidence);
  });

  it('applies a hedge penalty that lowers confidence', () => {
    const claimA = buildClaim();
    const cleanClaimB = buildClaim({
      id: 'claim-b',
      depositionId: 'B',
      claimText: 'I went out briefly.',
      keywords: ['went', 'out'],
    });
    const hedgedClaimB = buildClaim({
      ...cleanClaimB,
      hedges: ['maybe'],
    });

    const withoutHedge = scoreContradiction({
      pair: buildPair(),
      classification: buildClassification('DIRECT'),
      claimA,
      claimB: cleanClaimB,
      depositionDates: { A: null, B: null },
    });

    const withHedge = scoreContradiction({
      pair: buildPair(),
      classification: buildClassification('DIRECT'),
      claimA,
      claimB: hedgedClaimB,
      depositionDates: { A: null, B: null },
    });

    expect(withHedge.confidence).toBeLessThan(withoutHedge.confidence);
  });

  it('applies a self-correction penalty', () => {
    const claimA = buildClaim();
    const claimB = buildClaim({
      id: 'claim-b',
      depositionId: 'B',
      selfCorrectionSignals: ['might have done both'],
      claimText: 'I might have done both.',
      keywords: ['might', 'both'],
    });

    const withoutPenalty = scoreContradiction({
      pair: buildPair(),
      classification: buildClassification('DIRECT'),
      claimA,
      claimB: { ...claimB, selfCorrectionSignals: [] },
      depositionDates: { A: null, B: null },
    });

    const withPenalty = scoreContradiction({
      pair: buildPair(),
      classification: buildClassification('DIRECT'),
      claimA,
      claimB,
      depositionDates: { A: null, B: null },
    });

    expect(withPenalty.confidence).toBeLessThan(withoutPenalty.confidence);
  });

  it('maps severity thresholds correctly', () => {
    expect(severityFromConfidence(0.78)).toBe('HIGH');
    expect(severityFromConfidence(0.52)).toBe('MEDIUM');
    expect(severityFromConfidence(0.51)).toBe('LOW');
  });

  it('clamps confidence to the configured upper and lower bounds', () => {
    const highClaimA = buildClaim({
      specificity: 'exact',
      timeRefs: ['10pm'],
      keywords: ['sleep', '10pm'],
      topic: 'sleep timeline',
    });
    const highClaimB = buildClaim({
      id: 'claim-b',
      depositionId: 'B',
      specificity: 'exact',
      timeRefs: ['2am'],
      keywords: ['sleep', '2am'],
      topic: 'sleep timeline',
      claimText: 'I went to sleep at 2am.',
    });

    const highScore = scoreContradiction({
      pair: buildPair(),
      classification: buildClassification('DIRECT'),
      claimA: highClaimA,
      claimB: highClaimB,
      depositionDates: { A: null, B: null },
    });

    const lowScore = scoreContradiction({
      pair: buildPair(),
      classification: buildClassification('FALSE_POSITIVE'),
      claimA: buildClaim({
        topic: 'food details',
        keywords: ['pizza'],
        specificity: 'vague',
        hedges: ["i don't remember"],
        selfCorrectionSignals: ['might have done both'],
      }),
      claimB: buildClaim({
        id: 'claim-b',
        depositionId: 'B',
        topic: 'shopping',
        entities: ['Tom'],
        keywords: ['groceries'],
        specificity: 'vague',
        hedges: ['maybe'],
        selfCorrectionSignals: ['might have done both'],
      }),
      depositionDates: { A: '2023-03-14', B: '2025-03-14' },
    });

    expect(highScore.confidence).toBeLessThanOrEqual(0.99);
    expect(lowScore.confidence).toBeGreaterThanOrEqual(0.01);
  });
});
