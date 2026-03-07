import {
  matchOutputSchema,
  type CandidatePair,
  type Claim,
} from '@/lib/schemas';
import {
  buildMatchingPrompt,
  MATCHING_SYSTEM_PROMPT,
} from '@/lib/llm/prompts';
import { generateStructuredOutput } from '@/lib/llm/structured';
import { hasConfiguredAnalysisModel } from '@/lib/llm/model';
import type { PipelineLogger } from '@/lib/pipeline/progress';
import {
  computeTopicOverlap,
  jaccard,
  sharedSignalTokenStats,
} from '@/lib/utils/overlap';
import {
  computeDateOverlap,
  computeTemporalConflict,
  datesConflict,
} from '@/lib/utils/temporal';

const MATCH_THRESHOLD = 0.15;
const STRONG_MATCH_THRESHOLD = 0.32;
const MAX_MATCH_CANDIDATES = 90;
const LLM_BATCH_SIZE = 30;

type MatcherResult = {
  pairs: CandidatePair[];
  degradedModes: string[];
  stats: {
    batchCount: number;
    candidateCapReached: boolean;
    candidateCount: number;
    mode: 'llm' | 'deterministic';
    repairedBatchCount: number;
    selectedCount: number;
  };
};

function buildReasons(claimA: Claim, claimB: Claim, overlapScore: number): string[] {
  const reasons: string[] = [];
  const sharedContent = sharedSignalTokenStats(claimA, claimB);

  if (claimA.topic === claimB.topic) {
    reasons.push(`shared topic: ${claimA.topic}`);
  }

  const entityOverlap = jaccard(claimA.entities, claimB.entities);
  if (entityOverlap > 0) {
    reasons.push(`shared entities overlap ${entityOverlap.toFixed(2)}`);
  }

  if (sharedContent.count >= 2 || sharedContent.longest >= 8) {
    reasons.push(
      `shared content terms ${sharedContent.count} (${sharedContent.tokens.slice(0, 4).join(', ')})`,
    );
  }

  const dateOverlap = computeDateOverlap(claimA, claimB);
  if (dateOverlap > 0) {
    reasons.push(`shared date refs`);
  }

  if (datesConflict(claimA, claimB)) {
    reasons.push(`date conflict (different calendar dates)`);
  }

  if (
    claimA.polarity !== claimB.polarity &&
    claimA.polarity !== 'uncertain' &&
    claimB.polarity !== 'uncertain'
  ) {
    reasons.push(`polarity opposition (${claimA.polarity} vs ${claimB.polarity})`);
  }

  const timeConflict = computeTemporalConflict(claimA, claimB);
  if (timeConflict > 0) {
    reasons.push(`temporal tension ${timeConflict.toFixed(2)}`);
  }

  reasons.push(`topic overlap ${overlapScore.toFixed(2)}`);
  return reasons;
}

function deterministicPrefilter(claimsA: Claim[], claimsB: Claim[]): CandidatePair[] {
  const candidates: CandidatePair[] = [];

  for (const claimA of claimsA) {
    for (const claimB of claimsB) {
      const overlapScore = computeTopicOverlap(claimA, claimB);
      const entityOverlap = jaccard(claimA.entities, claimB.entities);
      const temporalConflict = computeTemporalConflict(claimA, claimB);
      const dateOverlap = computeDateOverlap(claimA, claimB);
      const sharedContent = sharedSignalTokenStats(claimA, claimB);
      const hasPolarityOpposition =
        claimA.polarity !== claimB.polarity &&
        claimA.polarity !== 'uncertain' &&
        claimB.polarity !== 'uncertain';
      const hasSharedContentSignal =
        sharedContent.count >= 2 || sharedContent.longest >= 8;

      // --- Anti-signal: both claims have dates but none overlap. ---
      // If both claims carry explicit date references that point to different
      // calendar dates, a shared topic alone is not enough — the claims are
      // about different events.  We only keep the pair if there is a stronger
      // signal (entity overlap or polarity flip) that justifies comparison.
      const dateAntiSignal = datesConflict(claimA, claimB);
      if (dateAntiSignal && entityOverlap === 0 && !hasPolarityOpposition) {
        continue;
      }

      // --- Positive keep signals ---
      const shouldKeep =
        overlapScore >= MATCH_THRESHOLD ||
        entityOverlap > 0 ||
        hasSharedContentSignal ||
        temporalConflict > 0 ||
        dateOverlap > 0 ||
        (hasPolarityOpposition && (entityOverlap > 0 || dateOverlap > 0 || overlapScore >= 0.1)) ||
        claimA.topic === claimB.topic;

      if (!shouldKeep) {
        continue;
      }

      // Boost effective score for pairs that share a date ref — these are
      // about the same event and should rank higher in the candidate list.
      const entityBoost = entityOverlap >= 0.15 ? 0.1 : 0;
      const contentBoost = hasSharedContentSignal ? 0.12 : 0;
      const dateBoost = dateOverlap > 0 ? 0.25 : 0;
      const polarityBoost = hasPolarityOpposition ? 0.15 : 0;

      candidates.push({
        claimAId: claimA.id,
        claimBId: claimB.id,
        matchReasons: buildReasons(claimA, claimB, overlapScore),
        overlapScore: Math.min(
          overlapScore + dateBoost + polarityBoost + entityBoost + contentBoost,
          1,
        ),
      });
    }
  }

  return candidates
    .sort((left, right) => right.overlapScore - left.overlapScore)
    .slice(0, MAX_MATCH_CANDIDATES);
}

function deterministicSelection(candidates: CandidatePair[]): CandidatePair[] {
  return candidates.filter((candidate) => {
    const hasStrongReason = candidate.matchReasons.some((reason) =>
      reason.includes('shared topic') ||
      reason.includes('shared entities') ||
      reason.includes('shared content terms') ||
      reason.includes('shared date refs') ||
      reason.includes('polarity opposition'),
    );

    return candidate.overlapScore >= STRONG_MATCH_THRESHOLD || hasStrongReason;
  });
}

function chunkCandidates(candidates: CandidatePair[]): CandidatePair[][] {
  const batches: CandidatePair[][] = [];

  for (let index = 0; index < candidates.length; index += LLM_BATCH_SIZE) {
    batches.push(candidates.slice(index, index + LLM_BATCH_SIZE));
  }

  return batches;
}

function dedupePairs(pairs: CandidatePair[]): CandidatePair[] {
  const seen = new Set<string>();
  const deduped: CandidatePair[] = [];

  for (const pair of pairs) {
    const key = `${pair.claimAId}__${pair.claimBId}`;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    deduped.push(pair);
  }

  return deduped;
}

export async function matchClaims(
  claimsA: Claim[],
  claimsB: Claim[],
  options?: {
    logger?: PipelineLogger;
  },
): Promise<MatcherResult> {
  const degradedModes: string[] = [];
  const logger = options?.logger;
  const claimsById = new Map([...claimsA, ...claimsB].map((claim) => [claim.id, claim]));
  const candidates = deterministicPrefilter(claimsA, claimsB);

  await logger?.(
    'debug',
    `Prefilter compared ${claimsA.length} claim(s) from A against ${claimsB.length} from B and kept ${candidates.length} candidate pair(s).`,
  );

  if (candidates.length === MAX_MATCH_CANDIDATES) {
    degradedModes.push('matcher-candidate-cap-reached');
    await logger?.(
      'warn',
      `Candidate list hit the cap of ${MAX_MATCH_CANDIDATES}; lower-ranked pairs were dropped before matching.`,
    );
  }

  if (!hasConfiguredAnalysisModel()) {
    degradedModes.push('matcher-deterministic-fallback');
    const pairs = dedupePairs(deterministicSelection(candidates));
    await logger?.(
      'warn',
      `Matcher is running in deterministic fallback mode and kept ${pairs.length} pair(s).`,
    );
    return {
      pairs,
      degradedModes,
      stats: {
        batchCount: 0,
        candidateCapReached: candidates.length === MAX_MATCH_CANDIDATES,
        candidateCount: candidates.length,
        mode: 'deterministic',
        repairedBatchCount: 0,
        selectedCount: pairs.length,
      },
    };
  }

  try {
    const batches = chunkCandidates(candidates);
    const recallGuardPairs = deterministicSelection(candidates);
    const selected: CandidatePair[] = [];
    let repairedBatchCount = 0;

    for (const [index, batch] of batches.entries()) {
      await logger?.(
        'debug',
        `Submitting matcher batch ${index + 1}/${batches.length} with ${batch.length} candidate pair(s).`,
      );

      const { output, repaired } = await generateStructuredOutput({
        schema: matchOutputSchema,
        system: MATCHING_SYSTEM_PROMPT,
        prompt: buildMatchingPrompt(
          batch.map((pair) => ({
            ...pair,
            claimA: claimsById.get(pair.claimAId)!,
            claimB: claimsById.get(pair.claimBId)!,
          })),
        ),
        name: 'candidate_contradiction_pairs',
        description: 'Plausible contradiction candidates worth downstream classification.',
        temperature: 0.1,
      });

      if (repaired) {
        repairedBatchCount += 1;
        degradedModes.push('matcher-repair-pass');
      }

      const pairLookup = new Map(
        batch.map((candidate) => [`${candidate.claimAId}__${candidate.claimBId}`, candidate]),
      );

      selected.push(
        ...output.pairs
          .map((pair) => pairLookup.get(`${pair.claimAId}__${pair.claimBId}`))
          .filter((pair): pair is CandidatePair => pair !== undefined),
      );

      await logger?.(
        repaired ? 'debug' : 'info',
        `Matcher batch ${index + 1}/${batches.length} selected ${output.pairs.length} pair(s)${repaired ? ' after schema repair' : ''}.`,
      );
    }

    const pairs = dedupePairs([...selected, ...recallGuardPairs]);
    await logger?.(
      'debug',
      `Matcher deduped ${selected.length} model-selected pair(s) plus ${recallGuardPairs.length} deterministic recall-guard pair(s) into ${pairs.length} unique pair(s).`,
    );

    return {
      pairs,
      degradedModes,
      stats: {
        batchCount: batches.length,
        candidateCapReached: candidates.length === MAX_MATCH_CANDIDATES,
        candidateCount: candidates.length,
        mode: 'llm',
        repairedBatchCount,
        selectedCount: pairs.length,
      },
    };
  } catch (error) {
    degradedModes.push('matcher-deterministic-fallback');
    const pairs = dedupePairs(deterministicSelection(candidates));
    await logger?.(
      'warn',
      `Matcher batch processing failed, falling back to deterministic selection with ${pairs.length} pair(s).`,
    );
    return {
      pairs,
      degradedModes,
      stats: {
        batchCount: 0,
        candidateCapReached: candidates.length === MAX_MATCH_CANDIDATES,
        candidateCount: candidates.length,
        mode: 'deterministic',
        repairedBatchCount: 0,
        selectedCount: pairs.length,
      },
    };
  }
}
