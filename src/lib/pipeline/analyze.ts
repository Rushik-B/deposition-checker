import type { AnalyzeRequest, AnalyzeResponse, Claim, Classification } from '@/lib/schemas';
import { analyzeResponseSchema } from '@/lib/schemas';
import { classifyPairs } from '@/lib/pipeline/classifier';
import { extractClaims } from '@/lib/pipeline/extractor';
import { matchClaims } from '@/lib/pipeline/matcher';
import { normalizeTranscript } from '@/lib/pipeline/normalizer';
import type {
  PipelineLogLevel,
  PipelineStageId,
} from '@/lib/pipeline/progress';
import { scoreContradictions } from '@/lib/pipeline/scorer';
import { getProvider, hasConfiguredAnalysisModel } from '@/lib/llm/model';

function elapsedMs(start: number): number {
  return Math.round(performance.now() - start);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

type AnalyzeObserver = {
  onLog?: (event: {
    level: PipelineLogLevel;
    message: string;
    stage: PipelineStageId | 'system';
  }) => Promise<void> | void;
  onStage?: (event: {
    durationMs?: number;
    message: string;
    stage: PipelineStageId;
    status: 'started' | 'completed' | 'failed';
  }) => Promise<void> | void;
};

async function emitLog(
  observer: AnalyzeObserver | undefined,
  stage: PipelineStageId | 'system',
  level: PipelineLogLevel,
  message: string,
): Promise<void> {
  await observer?.onLog?.({ level, message, stage });
}

async function emitStage(
  observer: AnalyzeObserver | undefined,
  event: {
    durationMs?: number;
    message: string;
    stage: PipelineStageId;
    status: 'started' | 'completed' | 'failed';
  },
): Promise<void> {
  await observer?.onStage?.(event);
}

async function emitNewDegradedModes(
  observer: AnalyzeObserver | undefined,
  stage: PipelineStageId,
  allDegradedModes: string[],
  nextModes: string[],
): Promise<void> {
  const nextUniqueModes = unique(nextModes);
  const knownModes = new Set(allDegradedModes);
  const freshModes = nextUniqueModes.filter((mode) => !knownModes.has(mode));

  allDegradedModes.push(...freshModes);

  for (const mode of freshModes) {
    await emitLog(observer, stage, 'warn', `Degraded mode active: ${mode}`);
  }
}

export async function analyzeTranscripts(
  request: AnalyzeRequest,
  observer?: AnalyzeObserver,
): Promise<AnalyzeResponse> {
  const totalStart = performance.now();
  const degradedModes: string[] = [];
  const provider = getProvider();
  const hasAnalysisModel = hasConfiguredAnalysisModel(provider);

  await emitLog(
    observer,
    'system',
    'info',
    hasAnalysisModel
      ? `Analysis provider ${provider} is configured. Running full pipeline.`
      : `Analysis provider ${provider} is not configured. Heuristic fallback stages will run.`,
  );

  await emitStage(observer, {
    stage: 'normalize',
    status: 'started',
    message: 'Parsing transcript structure and chronology.',
  });
  const normalizeStart = performance.now();
  const transcriptA = normalizeTranscript(request.transcriptA, 'A');
  const transcriptB = normalizeTranscript(request.transcriptB, 'B');
  await emitNewDegradedModes(observer, 'normalize', degradedModes, [
    ...transcriptA.degradedModes,
    ...transcriptB.degradedModes,
  ]);
  const normalizeMs = elapsedMs(normalizeStart);
  await emitLog(
    observer,
    'normalize',
    'info',
    `Normalized transcript A into ${transcriptA.turns.length} turns and transcript B into ${transcriptB.turns.length} turns.`,
  );
  await emitStage(observer, {
    durationMs: normalizeMs,
    stage: 'normalize',
    status: 'completed',
    message: 'Transcript structure is ready for claim extraction.',
  });

  await emitStage(observer, {
    stage: 'extract',
    status: 'started',
    message: 'Extracting atomic claims from both depositions.',
  });
  const extractStart = performance.now();
  const [extractedA, extractedB] = await Promise.all([
    extractClaims(transcriptA),
    extractClaims(transcriptB),
  ]);
  await emitNewDegradedModes(observer, 'extract', degradedModes, [
    ...extractedA.degradedModes,
    ...extractedB.degradedModes,
  ]);
  const extractMs = elapsedMs(extractStart);
  await emitLog(
    observer,
    'extract',
    'info',
    `Extracted ${extractedA.claims.length} claims from A and ${extractedB.claims.length} claims from B across ${extractedA.stats.chunks + extractedB.stats.chunks} chunks.`,
  );
  await emitLog(
    observer,
    'extract',
    extractedA.stats.mode === 'heuristic' || extractedB.stats.mode === 'heuristic'
      ? 'warn'
      : 'info',
    `Extraction mode: A=${extractedA.stats.mode}, B=${extractedB.stats.mode}. Repairs: ${extractedA.stats.repairedChunks + extractedB.stats.repairedChunks}.`,
  );
  await emitStage(observer, {
    durationMs: extractMs,
    stage: 'extract',
    status: 'completed',
    message: 'Claims extracted and deduplicated.',
  });

  await emitStage(observer, {
    stage: 'match',
    status: 'started',
    message: 'Comparing extracted claims to find contradiction candidates.',
  });
  const matchStart = performance.now();
  const matched = await matchClaims(extractedA.claims, extractedB.claims);
  await emitNewDegradedModes(observer, 'match', degradedModes, matched.degradedModes);
  const matchMs = elapsedMs(matchStart);
  await emitLog(
    observer,
    'match',
    matched.stats.mode === 'deterministic' ? 'warn' : 'info',
    `Candidate prefilter kept ${matched.stats.candidateCount} pairs and forwarded ${matched.stats.selectedCount} to classification.`,
  );
  if (matched.stats.batchCount > 0) {
    await emitLog(
      observer,
      'match',
      'info',
      `Matcher ran ${matched.stats.batchCount} LLM batches with ${matched.stats.repairedBatchCount} repair passes.`,
    );
  }
  await emitStage(observer, {
    durationMs: matchMs,
    stage: 'match',
    status: 'completed',
    message: 'Candidate contradiction pairs are ready for classification.',
  });

  const claimsById = new Map<string, Claim>(
    [...extractedA.claims, ...extractedB.claims].map((claim) => [claim.id, claim]),
  );

  await emitStage(observer, {
    stage: 'classify',
    status: 'started',
    message: 'Classifying candidate pairs into contradiction types.',
  });
  const classifyStart = performance.now();
  const classified = await classifyPairs(matched.pairs, claimsById);
  await emitNewDegradedModes(observer, 'classify', degradedModes, classified.degradedModes);
  const classifyMs = elapsedMs(classifyStart);
  await emitLog(
    observer,
    'classify',
    classified.stats.mode === 'heuristic' ? 'warn' : 'info',
    `Classified ${classified.stats.pairCount} pairs and marked ${classified.stats.surfacedCount} for scoring.`,
  );
  if (classified.stats.repairedCount > 0 || classified.stats.fallbackCount > 0) {
    await emitLog(
      observer,
      'classify',
      classified.stats.fallbackCount > 0 ? 'warn' : 'info',
      `Classifier repairs: ${classified.stats.repairedCount}. Heuristic fallbacks: ${classified.stats.fallbackCount}.`,
    );
  }
  await emitStage(observer, {
    durationMs: classifyMs,
    stage: 'classify',
    status: 'completed',
    message: 'Candidate pairs have been typed and filtered.',
  });

  await emitStage(observer, {
    stage: 'score',
    status: 'started',
    message: 'Applying deterministic confidence scoring and ranking.',
  });
  const scoreStart = performance.now();
  const surfacedPairs = classified.classifications
    .filter((classification) => classification.shouldSurface)
    .map((classification) => {
      const pair = matched.pairs.find(
        (candidate) =>
          `${candidate.claimAId}__${candidate.claimBId}` === classification.pairId,
      );

      return pair ? { classification, pair } : null;
    })
    .filter(
      (
        item,
      ): item is {
        classification: Classification;
        pair: (typeof matched.pairs)[number];
      } => item !== null,
    );

  const contradictions = scoreContradictions(
    surfacedPairs.map(({ classification, pair }) => ({
      classification,
      pair,
      claimA: claimsById.get(pair.claimAId)!,
      claimB: claimsById.get(pair.claimBId)!,
    })),
    {
      A: transcriptA.date,
      B: transcriptB.date,
    },
  ).sort((left, right) => right.confidence - left.confidence);
  const scoreMs = elapsedMs(scoreStart);
  await emitLog(
    observer,
    'score',
    'info',
    `Scored ${contradictions.length} surfaced contradictions and sorted them by confidence.`,
  );
  await emitStage(observer, {
    durationMs: scoreMs,
    stage: 'score',
    status: 'completed',
    message: 'Scoring complete. Results are ready for review.',
  });

  return analyzeResponseSchema.parse({
    contradictions,
    meta: {
      counts: {
        transcriptATurns: transcriptA.turns.length,
        transcriptBTurns: transcriptB.turns.length,
        claimsA: extractedA.claims.length,
        claimsB: extractedB.claims.length,
        candidatePairs: matched.pairs.length,
        surfacedPairs: contradictions.length,
      },
      timingsMs: {
        normalize: normalizeMs,
        extract: extractMs,
        match: matchMs,
        classify: classifyMs,
        score: scoreMs,
        total: elapsedMs(totalStart),
      },
      degradedModes: unique(degradedModes),
      provider,
      witnessName: transcriptA.witnessName ?? transcriptB.witnessName,
      depositionDates: {
        A: transcriptA.date,
        B: transcriptB.date,
      },
    },
  });
}
