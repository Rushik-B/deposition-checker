import type {
  CandidatePair,
  Claim,
  Classification,
  ContradictionType,
  ScoredContradiction,
  Severity,
} from '@/lib/schemas';
import { computeHedgeScore } from '@/lib/utils/hedging';
import { computeTopicOverlap } from '@/lib/utils/overlap';
import { mapSpecificity } from '@/lib/utils/specificity';
import { computeGapDays, computeTemporalConflict } from '@/lib/utils/temporal';

export const BASE_SCORES: Record<ContradictionType, number> = {
  DIRECT: 0.58,
  INFERENTIAL: 0.42,
  FALSE_POSITIVE: 0.1,
};

const SELF_CORRECTION_WEIGHTS = new Map<string, number>([
  ['might have done both', 1],
  ["i don't remember exactly", 0.8],
  ['i do not remember exactly', 0.8],
  ["i didn't say", 0.6],
  ['i did not say', 0.6],
  ['could have', 0.6],
]);

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function round(value: number): number {
  return Number(value.toFixed(4));
}

export function computeSelfCorrectionScore(signals: string[]): number {
  if (signals.length === 0) {
    return 0;
  }

  return signals.reduce((max, signal) => {
    return Math.max(max, SELF_CORRECTION_WEIGHTS.get(signal.toLowerCase()) ?? 0.4);
  }, 0);
}

export function severityFromConfidence(confidence: number): Severity {
  if (confidence >= 0.78) {
    return 'HIGH';
  }

  if (confidence >= 0.52) {
    return 'MEDIUM';
  }

  return 'LOW';
}

type ScoreContext = {
  pair: CandidatePair;
  classification: Classification;
  claimA: Claim;
  claimB: Claim;
  depositionDates: {
    A: string | null;
    B: string | null;
  };
};

export function scoreContradiction({
  pair,
  classification,
  claimA,
  claimB,
  depositionDates,
}: ScoreContext): ScoredContradiction {
  const topicAlignment = computeTopicOverlap(claimA, claimB);
  const specificityScore = Math.min(
    mapSpecificity(claimA.specificity),
    mapSpecificity(claimB.specificity),
  );
  const temporalConflict = computeTemporalConflict(claimA, claimB);
  const hedgePenalty = Math.max(
    computeHedgeScore(claimA.hedges),
    computeHedgeScore(claimB.hedges),
  );
  const selfCorrectionPenalty = Math.max(
    computeSelfCorrectionScore(claimA.selfCorrectionSignals),
    computeSelfCorrectionScore(claimB.selfCorrectionSignals),
  );
  const gapDays = computeGapDays(depositionDates.A, depositionDates.B);
  const depositionGapPenalty = gapDays ? Math.min(gapDays / 365, 1) : 0;
  const rawScore =
    BASE_SCORES[classification.type] +
    0.18 * topicAlignment +
    0.14 * specificityScore +
    0.1 * temporalConflict -
    0.16 * hedgePenalty -
    0.1 * selfCorrectionPenalty -
    0.06 * depositionGapPenalty;
  const confidence = round(clamp(rawScore, 0.01, 0.99));

  return {
    id: `${pair.claimAId}__${pair.claimBId}`,
    type: classification.type,
    severity: severityFromConfidence(confidence),
    confidence,
    reasoning: classification.reasoning,
    conflictingDimension: classification.conflictingDimension,
    matchReasons: pair.matchReasons,
    claimA,
    claimB,
    scoreBreakdown: {
      base: BASE_SCORES[classification.type],
      topicAlignment: {
        signal: round(topicAlignment),
        contribution: round(0.18 * topicAlignment),
      },
      specificity: {
        signal: round(specificityScore),
        contribution: round(0.14 * specificityScore),
      },
      temporalConflict: {
        signal: round(temporalConflict),
        contribution: round(0.1 * temporalConflict),
      },
      hedgePenalty: {
        signal: round(hedgePenalty),
        contribution: round(-0.16 * hedgePenalty),
      },
      selfCorrectionPenalty: {
        signal: round(selfCorrectionPenalty),
        contribution: round(-0.1 * selfCorrectionPenalty),
      },
      depositionGapPenalty: {
        signal: round(depositionGapPenalty),
        contribution: round(-0.06 * depositionGapPenalty),
      },
      rawScore: round(rawScore),
      confidence,
    },
  };
}

export function scoreContradictions(
  items: Array<{
    pair: CandidatePair;
    classification: Classification;
    claimA: Claim;
    claimB: Claim;
  }>,
  depositionDates: {
    A: string | null;
    B: string | null;
  },
): ScoredContradiction[] {
  return items.map((item) =>
    scoreContradiction({
      ...item,
      depositionDates,
    }),
  );
}
