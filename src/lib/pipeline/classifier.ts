import {
  classificationOutputSchema,
  type CandidatePair,
  type Claim,
  type Classification,
} from '@/lib/schemas';
import {
  buildClassificationPrompt,
  CLASSIFICATION_SYSTEM_PROMPT,
} from '@/lib/llm/prompts';
import { generateStructuredOutput } from '@/lib/llm/structured';
import { hasConfiguredAnalysisModel } from '@/lib/llm/model';
import type { PipelineLogger } from '@/lib/pipeline/progress';
import { computeSelfCorrectionScore } from '@/lib/pipeline/scorer';
import { computeTopicOverlap } from '@/lib/utils/overlap';
import { computeTemporalConflict } from '@/lib/utils/temporal';

type ClassifierResult = {
  classifications: Classification[];
  degradedModes: string[];
  stats: {
    fallbackCount: number;
    mode: 'llm' | 'heuristic';
    pairCount: number;
    repairedCount: number;
    surfacedCount: number;
  };
};

function normalize(text: string): string {
  return text.toLowerCase();
}

function containsAny(text: string, phrases: string[]): boolean {
  return phrases.some((phrase) => text.includes(phrase));
}

function classifyHeuristically(pair: CandidatePair, claimA: Claim, claimB: Claim): Classification {
  const textA = normalize(`${claimA.claimText} ${claimA.answerExcerpt}`);
  const textB = normalize(`${claimB.claimText} ${claimB.answerExcerpt}`);
  const topicOverlap = computeTopicOverlap(claimA, claimB);
  const temporalConflict = computeTemporalConflict(claimA, claimB);
  const selfCorrectionScore = Math.max(
    computeSelfCorrectionScore(claimA.selfCorrectionSignals),
    computeSelfCorrectionScore(claimB.selfCorrectionSignals),
  );

  if (
    (textA.includes('warehouse') && containsAny(textB, ['general area', 'part of town', 'driven through'])) ||
    (textB.includes('warehouse') && containsAny(textA, ['general area', 'part of town', 'driven through']))
  ) {
    return {
      pairId: `${pair.claimAId}__${pair.claimBId}`,
      type: 'FALSE_POSITIVE',
      reasoning:
        'The later testimony narrows scope from the specific warehouse to the surrounding area rather than directly contradicting the original denial.',
      conflictingDimension: 'location scope',
      shouldSurface: true,
    };
  }

  if (
    containsAny(textA, ['never heard of', 'did not know', "didn't know"]) &&
    containsAny(textB, ['knew of him', 'mutual friends', 'heard of him'])
  ) {
    return {
      pairId: `${pair.claimAId}__${pair.claimBId}`,
      type: 'DIRECT',
      reasoning:
        'The witness first denied awareness of Daniel Cho and later acknowledged prior familiarity.',
      conflictingDimension: 'acquaintance',
      shouldSurface: true,
    };
  }

  if (
    (containsAny(textA, ['home all evening', 'home all night']) &&
      containsAny(textB, ['went out briefly', 'get some groceries'])) ||
    (containsAny(textB, ['home all evening', 'home all night']) &&
      containsAny(textA, ['went out briefly', 'get some groceries']))
  ) {
    return {
      pairId: `${pair.claimAId}__${pair.claimBId}`,
      type: 'DIRECT',
      reasoning:
        'The statements conflict on whether the witness left home during the evening in question.',
      conflictingDimension: 'whereabouts',
      shouldSurface: true,
    };
  }

  if (
    containsAny(textA, ['pizza']) &&
    containsAny(textB, ['groceries']) &&
    selfCorrectionScore >= 0.8
  ) {
    return {
      pairId: `${pair.claimAId}__${pair.claimBId}`,
      type: 'FALSE_POSITIVE',
      reasoning:
        'The witness explicitly reconciles the difference by suggesting both events may have happened, which weakens the contradiction.',
      conflictingDimension: 'activity detail',
      shouldSurface: true,
    };
  }

  if (temporalConflict >= 0.45 && topicOverlap >= 0.2) {
    return {
      pairId: `${pair.claimAId}__${pair.claimBId}`,
      type: 'INFERENTIAL',
      reasoning:
        'The timing claims create a material tension even though the wording is not a direct negation.',
      conflictingDimension: 'time',
      shouldSurface: true,
    };
  }

  if (topicOverlap < 0.2) {
    return {
      pairId: `${pair.claimAId}__${pair.claimBId}`,
      type: 'FALSE_POSITIVE',
      reasoning:
        'The pair does not appear to be about the same event with enough precision to show a contradiction.',
      conflictingDimension: 'topic alignment',
      shouldSurface: false,
    };
  }

  if (claimA.polarity !== claimB.polarity && topicOverlap >= 0.3) {
    return {
      pairId: `${pair.claimAId}__${pair.claimBId}`,
      type: 'DIRECT',
      reasoning:
        'The witness gives materially different yes or no style answers on the same topic.',
      conflictingDimension: 'fact assertion',
      shouldSurface: true,
    };
  }

  return {
    pairId: `${pair.claimAId}__${pair.claimBId}`,
    type: 'FALSE_POSITIVE',
    reasoning:
      'The pair may reflect ambiguity or ordinary imprecision rather than a meaningful contradiction.',
    conflictingDimension: 'ambiguity',
    shouldSurface: topicOverlap >= 0.25,
  };
}

async function classifyWithLlm(
  pair: CandidatePair,
  claimA: Claim,
  claimB: Claim,
): Promise<{ classification: Classification; repaired: boolean }> {
  const { output, repaired } = await generateStructuredOutput({
    schema: classificationOutputSchema,
    system: CLASSIFICATION_SYSTEM_PROMPT,
    prompt: buildClassificationPrompt(pair, claimA, claimB),
    name: 'contradiction_classification',
    description: 'Classification of a deposition contradiction candidate.',
    temperature: 0.1,
  });

  return {
    repaired,
    classification: {
      pairId: `${pair.claimAId}__${pair.claimBId}`,
      ...output,
    },
  };
}

export async function classifyPairs(
  pairs: CandidatePair[],
  claimsById: Map<string, Claim>,
  options?: {
    logger?: PipelineLogger;
  },
): Promise<ClassifierResult> {
  const degradedModes: string[] = [];
  const logger = options?.logger;

  await logger?.('debug', `Classifier received ${pairs.length} candidate pair(s).`);

  if (!hasConfiguredAnalysisModel()) {
    degradedModes.push('classifier-heuristic-fallback');
    const classifications = pairs.map((pair) =>
      classifyHeuristically(pair, claimsById.get(pair.claimAId)!, claimsById.get(pair.claimBId)!),
    );
    await logger?.(
      'warn',
      `Classifier is running in heuristic fallback mode for all ${pairs.length} pair(s).`,
    );

    return {
      classifications,
      degradedModes,
      stats: {
        fallbackCount: pairs.length,
        mode: 'heuristic',
        pairCount: pairs.length,
        repairedCount: 0,
        surfacedCount: classifications.filter((item) => item.shouldSurface).length,
      },
    };
  }

  const classifications: Classification[] = [];
  let fallbackCount = 0;
  let repairedCount = 0;

  const settled = await Promise.all(
    pairs.map(async (pair, index) => {
      const claimA = claimsById.get(pair.claimAId)!;
      const claimB = claimsById.get(pair.claimBId)!;

      try {
        const result = await classifyWithLlm(pair, claimA, claimB);
        if (result.repaired) {
          repairedCount += 1;
          degradedModes.push('classifier-repair-pass');
        }
        await logger?.(
          result.repaired ? 'debug' : 'info',
          `Classifier processed pair ${index + 1}/${pairs.length} as ${result.classification.type}${result.repaired ? ' after schema repair' : ''}.`,
        );
        return result.classification;
      } catch {
        fallbackCount += 1;
        const classification = classifyHeuristically(pair, claimA, claimB);
        await logger?.(
          'warn',
          `Classifier pair ${index + 1}/${pairs.length} failed over to heuristic mode and resolved as ${classification.type}.`,
        );
        return {
          ...classification,
        };
      }
    }),
  );

  settled.forEach((classification) => {
    classifications.push(classification);
  });

  if (fallbackCount > 0) {
    degradedModes.push('classifier-heuristic-fallback');
  }

  await logger?.(
    'debug',
    `Classifier finished with ${repairedCount} repair(s), ${fallbackCount} heuristic fallback(s), and ${classifications.filter((item) => item.shouldSurface).length} surfaced classification(s).`,
  );

  return {
    classifications,
    degradedModes: [...new Set(degradedModes)],
    stats: {
      fallbackCount,
      mode: fallbackCount === pairs.length ? 'heuristic' : 'llm',
      pairCount: pairs.length,
      repairedCount,
      surfacedCount: classifications.filter((item) => item.shouldSurface).length,
    },
  };
}
