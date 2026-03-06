import type { AnalyzeRequest, AnalyzeResponse, Claim, Classification } from '@/lib/schemas';
import { analyzeResponseSchema } from '@/lib/schemas';
import { classifyPairs } from '@/lib/pipeline/classifier';
import { extractClaims } from '@/lib/pipeline/extractor';
import { matchClaims } from '@/lib/pipeline/matcher';
import { normalizeTranscript } from '@/lib/pipeline/normalizer';
import { scoreContradictions } from '@/lib/pipeline/scorer';
import { getProvider } from '@/lib/llm/model';

function elapsedMs(start: number): number {
  return Math.round(performance.now() - start);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export async function analyzeTranscripts(
  request: AnalyzeRequest,
): Promise<AnalyzeResponse> {
  const totalStart = performance.now();
  const degradedModes: string[] = [];

  const normalizeStart = performance.now();
  const transcriptA = normalizeTranscript(request.transcriptA, 'A');
  const transcriptB = normalizeTranscript(request.transcriptB, 'B');
  degradedModes.push(...transcriptA.degradedModes, ...transcriptB.degradedModes);
  const normalizeMs = elapsedMs(normalizeStart);

  const extractStart = performance.now();
  const [extractedA, extractedB] = await Promise.all([
    extractClaims(transcriptA),
    extractClaims(transcriptB),
  ]);
  degradedModes.push(...extractedA.degradedModes, ...extractedB.degradedModes);
  const extractMs = elapsedMs(extractStart);

  const matchStart = performance.now();
  const matched = await matchClaims(extractedA.claims, extractedB.claims);
  degradedModes.push(...matched.degradedModes);
  const matchMs = elapsedMs(matchStart);

  const claimsById = new Map<string, Claim>(
    [...extractedA.claims, ...extractedB.claims].map((claim) => [claim.id, claim]),
  );

  const classifyStart = performance.now();
  const classified = await classifyPairs(matched.pairs, claimsById);
  degradedModes.push(...classified.degradedModes);
  const classifyMs = elapsedMs(classifyStart);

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
      provider: getProvider(),
      witnessName: transcriptA.witnessName ?? transcriptB.witnessName,
      depositionDates: {
        A: transcriptA.date,
        B: transcriptB.date,
      },
    },
  });
}
