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
import { computeTopicOverlap, jaccard } from '@/lib/utils/overlap';
import { computeTemporalConflict } from '@/lib/utils/temporal';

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

  if (claimA.topic === claimB.topic) {
    reasons.push(`shared topic: ${claimA.topic}`);
  }

  const entityOverlap = jaccard(claimA.entities, claimB.entities);
  if (entityOverlap > 0) {
    reasons.push(`shared entities overlap ${entityOverlap.toFixed(2)}`);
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
      const shouldKeep =
        overlapScore >= MATCH_THRESHOLD ||
        entityOverlap > 0 ||
        temporalConflict > 0 ||
        claimA.topic === claimB.topic;

      if (!shouldKeep) {
        continue;
      }

      candidates.push({
        claimAId: claimA.id,
        claimBId: claimB.id,
        matchReasons: buildReasons(claimA, claimB, overlapScore),
        overlapScore,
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
      reason.includes('shared topic') || reason.includes('shared entities'),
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
): Promise<MatcherResult> {
  const degradedModes: string[] = [];
  const claimsById = new Map([...claimsA, ...claimsB].map((claim) => [claim.id, claim]));
  const candidates = deterministicPrefilter(claimsA, claimsB);

  if (candidates.length === MAX_MATCH_CANDIDATES) {
    degradedModes.push('matcher-candidate-cap-reached');
  }

  if (!hasConfiguredAnalysisModel()) {
    degradedModes.push('matcher-deterministic-fallback');
    const pairs = dedupePairs(deterministicSelection(candidates));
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
    const selected: CandidatePair[] = [];
    let repairedBatchCount = 0;

    for (const batch of batches) {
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
    }

    const pairs = dedupePairs(selected);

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
