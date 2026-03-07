import {
  extractionOutputSchema,
  type Claim,
  type ExtractedClaimDraft,
  type NormalizedTranscript,
  type NormalizedTurn,
  type Polarity,
} from '@/lib/schemas';
import {
  buildExtractionPrompt,
  EXTRACTION_SYSTEM_PROMPT,
} from '@/lib/llm/prompts';
import { generateStructuredOutput } from '@/lib/llm/structured';
import { hasConfiguredAnalysisModel } from '@/lib/llm/model';
import type { PipelineLogger } from '@/lib/pipeline/progress';
import { chunkTurns, dedupeClaims, estimateTokenCount } from '@/lib/utils/chunking';
import { extractHedges } from '@/lib/utils/hedging';
import { tokenize } from '@/lib/utils/overlap';
import { inferSpecificity } from '@/lib/utils/specificity';
import { extractDateRefs } from '@/lib/utils/temporal';

const TOKEN_BUDGET = 12_000;
const SELF_CORRECTION_PATTERNS = [
  'might have done both',
  "i don't remember exactly",
  'i do not remember exactly',
  "i didn't say",
  'i did not say',
  'could have',
];

const TOPIC_RULES = [
  {
    topic: 'whereabouts',
    pattern:
      /\b(home|evening|night|grocer|pizza|parking lot|went out|alone|neighbor|waved)\b/i,
  },
  {
    topic: 'sleep timeline',
    pattern: /\b(sleep|midnight|10:30|10pm|late)\b/i,
  },
  {
    topic: 'warehouse visit',
    pattern: /\b(hargrove|warehouse|part of town|general area|driven through)\b/i,
  },
  {
    topic: 'daniel cho acquaintance',
    pattern:
      /\b(daniel cho|mutual friends|heard of him|knew of him|met him)\b/i,
  },
  {
    topic: 'vehicle ownership',
    pattern: /\b(honda|civic|sold it|own)\b/i,
  },
];

const ENTITY_BLACKLIST = new Set([
  'A',
  'And',
  'Deposition',
  'Did',
  'Have',
  'Had',
  'I',
  'It',
  'March',
  'November',
  'No',
  'Portland',
  'Q',
  'September',
  'The',
  'What',
  'Where',
  'Who',
]);

type ExtractionResult = {
  claims: Claim[];
  degradedModes: string[];
  stats: {
    chunks: number;
    repairedChunks: number;
    tokenGuardTriggered: boolean;
    mode: 'llm' | 'heuristic';
  };
};

function extractTimeRefs(text: string): string[] {
  return Array.from(
    text.matchAll(/\b(\d{1,2}(?::\d{2})?\s?(?:am|pm)?|midnight|noon)\b/gi),
  ).map((match) => match[0]);
}

function extractEntities(text: string): string[] {
  const matches = Array.from(
    text.matchAll(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\b/g),
  ).map((match) => match[1].trim());

  return [...new Set(matches.filter((entity) => !ENTITY_BLACKLIST.has(entity)))];
}

function extractSelfCorrectionSignals(text: string): string[] {
  const normalized = text.toLowerCase();
  return SELF_CORRECTION_PATTERNS.filter((pattern) => normalized.includes(pattern));
}

function inferPolarity(text: string): Polarity {
  const normalized = text.toLowerCase();

  if (
    /\b(no|never|not|didn't|did not|don't|do not|haven't|have not|nothing)\b/.test(
      normalized,
    )
  ) {
    return 'deny';
  }

  if (/\b(maybe|might|i think|around|about|possibly)\b/.test(normalized)) {
    return 'uncertain';
  }

  return 'affirm';
}

function inferTopic(question: string, answerText: string): string {
  const combined = `${question} ${answerText}`;
  const directMatch = TOPIC_RULES.find((rule) => rule.pattern.test(combined));

  if (directMatch) {
    return directMatch.topic;
  }

  const keywords = tokenize(combined).slice(0, 3);
  return keywords.length > 0 ? keywords.join(' ') : 'general testimony';
}

function buildKeywords(question: string, answerText: string, topic: string): string[] {
  return [...new Set([
    ...tokenize(topic),
    ...tokenize(answerText),
    ...tokenize(question),
  ])].slice(0, 12);
}

function expandShortAnswer(question: string, sentence: string): string {
  const normalized = sentence.trim().toLowerCase().replace(/[.!?]+$/g, '');
  if (normalized === 'no' || normalized === 'no, never' || normalized === 'yes') {
    return `${question.replace(/[?]+$/g, '')}: ${normalized}`;
  }

  return sentence.trim();
}

function sentenceSplit(answer: string): string[] {
  return answer
    .split(/(?<=[.!?])\s+/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

const CONTEXTUAL_DATE_CUE_PATTERN =
  /\b(that|this|those|these)\s+(day|date|trip|meeting|briefing|audit|afternoon|morning|evening|week|conference|visit|call|hearing)\b/i;
const SHORT_CONTEXT_ANSWER_MAX_CHARS = 80;

function collectClaimDateRefs(
  transcript: NormalizedTranscript,
  turn: NormalizedTurn,
  texts: string[],
  extraRefs: string[] = [],
): string[] {
  const directRefs = extractDateRefs(texts.join(' '));
  const refs = new Set([...directRefs, ...extraRefs]);
  const shouldCarryPreviousDate =
    refs.size === 0 || CONTEXTUAL_DATE_CUE_PATTERN.test(texts.join(' '));

  if (!shouldCarryPreviousDate || turn.turnIndex === 0) {
    return [...refs];
  }

  const previousTurn = transcript.turns[turn.turnIndex - 1];
  if (!previousTurn) {
    return [...refs];
  }

  const previousRefs = extractDateRefs(`${previousTurn.question} ${previousTurn.answer}`);
  const previousAnswerIsBrief =
    previousTurn.answer.trim().length > 0 &&
    previousTurn.answer.trim().length <= SHORT_CONTEXT_ANSWER_MAX_CHARS;

  if (previousRefs.length === 0 || !previousAnswerIsBrief) {
    return [...refs];
  }

  previousRefs.forEach((ref) => refs.add(ref));
  return [...refs];
}

function mapDraftToClaim(
  transcript: NormalizedTranscript,
  draft: ExtractedClaimDraft,
  index: number,
): Claim | null {
  const turn = transcript.turns.find((candidate) => candidate.turnIndex === draft.turnIndex);
  if (!turn) {
    return null;
  }

  const combinedText = [turn.question, draft.claimText, draft.answerExcerpt].join(' ');
  const inferredPolarity = inferPolarity(combinedText);

  return {
    id: `${transcript.depositionId}-${draft.turnIndex}-${index}`,
    depositionId: transcript.depositionId,
    turnIndex: draft.turnIndex,
    question: turn.question,
    answerExcerpt: draft.answerExcerpt,
    claimText: draft.claimText,
    topic: draft.topic,
    entities: [...new Set([...draft.entities, ...extractEntities(combinedText)])],
    timeRefs: [...new Set([...draft.timeRefs, ...extractTimeRefs(combinedText)])],
    dateRefs: collectClaimDateRefs(
      transcript,
      turn,
      [turn.question, draft.claimText, draft.answerExcerpt],
      draft.dateRefs ?? [],
    ),
    polarity: inferredPolarity === 'affirm' ? draft.polarity : inferredPolarity,
    specificity: inferSpecificity(combinedText),
    hedges: [...new Set([...draft.hedges, ...extractHedges(combinedText)])],
    selfCorrectionSignals: [
      ...new Set([
        ...draft.selfCorrectionSignals,
        ...extractSelfCorrectionSignals(combinedText),
      ]),
    ],
    keywords: buildKeywords(
      turn.question,
      `${draft.claimText} ${draft.answerExcerpt}`,
      draft.topic,
    ),
  };
}

function buildHeuristicClaim(
  transcript: NormalizedTranscript,
  turn: NormalizedTurn,
  sentence: string,
  index: number,
): Claim {
  const expandedText = expandShortAnswer(turn.question, sentence);
  const topic = inferTopic(turn.question, expandedText);

  return {
    id: `${transcript.depositionId}-${turn.turnIndex}-${index}`,
    depositionId: transcript.depositionId,
    turnIndex: turn.turnIndex,
    question: turn.question,
    answerExcerpt: expandedText.slice(0, 220),
    claimText: expandedText,
    topic,
    entities: extractEntities(`${turn.question} ${expandedText}`),
    timeRefs: extractTimeRefs(expandedText),
    dateRefs: collectClaimDateRefs(transcript, turn, [turn.question, expandedText]),
    polarity: inferPolarity(expandedText),
    specificity: inferSpecificity(expandedText),
    hedges: extractHedges(expandedText),
    selfCorrectionSignals: extractSelfCorrectionSignals(expandedText),
    keywords: buildKeywords(turn.question, expandedText, topic),
  };
}

function heuristicExtractClaims(transcript: NormalizedTranscript): Claim[] {
  const claims: Claim[] = [];

  transcript.turns.forEach((turn) => {
    const sentences = sentenceSplit(turn.answer);
    const targets = sentences.length > 0 ? sentences : [turn.answer];

    targets.forEach((sentence, index) => {
      const trimmed = sentence.trim();
      if (trimmed.length < 3) {
        return;
      }

      claims.push(buildHeuristicClaim(transcript, turn, trimmed, index));
    });
  });

  return claims;
}

function sentenceCoverageScore(sentence: string, claim: Claim): number {
  const sentenceTokens = new Set(tokenize(sentence));
  if (sentenceTokens.size === 0) {
    return 1;
  }

  const claimTokens = new Set(
    tokenize(`${claim.claimText} ${claim.answerExcerpt}`),
  );
  if (claimTokens.size === 0) {
    return 0;
  }

  const overlap = [...sentenceTokens].filter((token) => claimTokens.has(token)).length;
  return overlap / sentenceTokens.size;
}

function isBackfillWorthySentence(sentence: string): boolean {
  return tokenize(sentence).length >= 3;
}

function backfillDroppedSentences(
  transcript: NormalizedTranscript,
  claims: Claim[],
): Claim[] {
  const claimsByTurn = new Map<number, Claim[]>();

  for (const claim of claims) {
    const existing = claimsByTurn.get(claim.turnIndex) ?? [];
    existing.push(claim);
    claimsByTurn.set(claim.turnIndex, existing);
  }

  const backfilledClaims: Claim[] = [];

  for (const turn of transcript.turns) {
    const turnClaims = claimsByTurn.get(turn.turnIndex) ?? [];
    const sentences = sentenceSplit(turn.answer);

    let nextIndex = turnClaims.length;

    for (const sentence of sentences) {
      const trimmed = sentence.trim();
      if (!trimmed || !isBackfillWorthySentence(trimmed)) {
        continue;
      }

      const covered = turnClaims.some(
        (claim) => sentenceCoverageScore(trimmed, claim) >= 0.5,
      );
      if (covered) {
        continue;
      }

      const backfilled = buildHeuristicClaim(
        transcript,
        turn,
        trimmed,
        nextIndex,
      );

      turnClaims.push(backfilled);
      backfilledClaims.push(backfilled);
      nextIndex += 1;
    }
  }

  return backfilledClaims.length > 0
    ? [...claims, ...backfilledClaims]
    : claims;
}

function guardTurnChunks(turns: NormalizedTurn[]): {
  chunks: NormalizedTurn[][];
  tokenGuardTriggered: boolean;
} {
  const pending = chunkTurns(turns);
  const guarded: NormalizedTurn[][] = [];
  let tokenGuardTriggered = false;

  while (pending.length > 0) {
    const chunk = pending.shift();
    if (!chunk) {
      continue;
    }

    const serialized = chunk
      .map((turn) => `${turn.turnIndex}\n${turn.question}\n${turn.answer}`)
      .join('\n');

    if (estimateTokenCount(serialized) > TOKEN_BUDGET && chunk.length > 1) {
      tokenGuardTriggered = true;
      const splitIndex = Math.ceil(chunk.length / 2);
      pending.unshift(chunk.slice(splitIndex), chunk.slice(0, splitIndex));
      continue;
    }

    guarded.push(chunk);
  }

  return { chunks: guarded, tokenGuardTriggered };
}

async function extractChunkWithLlm(
  transcript: NormalizedTranscript,
  turns: NormalizedTurn[],
): Promise<{ claims: Claim[]; repaired: boolean }> {
  const { output, repaired } = await generateStructuredOutput({
    schema: extractionOutputSchema,
    system: EXTRACTION_SYSTEM_PROMPT,
    prompt: buildExtractionPrompt(transcript, turns),
    name: 'deposition_claims',
    description: 'Atomic factual claims extracted from a deposition chunk.',
    temperature: 0.1,
  });

  const claims = output.claims
    .map((draft, index) => mapDraftToClaim(transcript, draft, index))
    .filter((claim): claim is Claim => claim !== null);

  return { claims, repaired };
}

export async function extractClaims(
  transcript: NormalizedTranscript,
  options?: {
    logger?: PipelineLogger;
  },
): Promise<ExtractionResult> {
  const degradedModes = [...transcript.degradedModes];
  const { chunks, tokenGuardTriggered } = guardTurnChunks(transcript.turns);
  const logger = options?.logger;

  await logger?.(
    'debug',
    `Transcript ${transcript.depositionId}: ${transcript.turns.length} turns split into ${chunks.length} extraction chunk(s).`,
  );

  if (tokenGuardTriggered) {
    degradedModes.push(
      `extractor-${transcript.depositionId.toLowerCase()}-token-guard`,
    );
    await logger?.(
      'debug',
      `Transcript ${transcript.depositionId}: token guard split oversized chunks before extraction.`,
    );
  }

  if (!hasConfiguredAnalysisModel()) {
    degradedModes.push(
      `extractor-${transcript.depositionId.toLowerCase()}-heuristic-fallback`,
    );
    await logger?.(
      'warn',
      `Transcript ${transcript.depositionId}: no analysis model configured, using heuristic extraction.`,
    );
    return {
      claims: dedupeClaims(heuristicExtractClaims(transcript)),
      degradedModes: [...new Set(degradedModes)],
      stats: {
        chunks: chunks.length,
        repairedChunks: 0,
        tokenGuardTriggered,
        mode: 'heuristic',
      },
    };
  }

  const llmClaims: Claim[] = [];
  let repairedChunks = 0;

  for (const [index, chunk] of chunks.entries()) {
    await logger?.(
      'debug',
      `Transcript ${transcript.depositionId}: extracting chunk ${index + 1}/${chunks.length} with ${chunk.length} turn(s).`,
    );

    try {
      const { claims, repaired } = await extractChunkWithLlm(transcript, chunk);
      if (repaired) {
        repairedChunks += 1;
        degradedModes.push(
          `extractor-${transcript.depositionId.toLowerCase()}-repair-pass`,
        );
      }
      llmClaims.push(...claims);
      await logger?.(
        repaired ? 'debug' : 'info',
        `Transcript ${transcript.depositionId}: chunk ${index + 1}/${chunks.length} yielded ${claims.length} claim(s)${repaired ? ' after schema repair' : ''}.`,
      );
    } catch (error) {
      degradedModes.push(
        `extractor-${transcript.depositionId.toLowerCase()}-heuristic-fallback`,
      );
      await logger?.(
        'warn',
        `Transcript ${transcript.depositionId}: chunk ${index + 1}/${chunks.length} failed, falling back to heuristic extraction for the full transcript.`,
      );
      return {
        claims: dedupeClaims(heuristicExtractClaims(transcript)),
        degradedModes: [...new Set(degradedModes)],
        stats: {
          chunks: chunks.length,
          repairedChunks,
          tokenGuardTriggered,
          mode: 'heuristic',
        },
      };
    }
  }

  const coverageSafeClaims = backfillDroppedSentences(transcript, llmClaims);
  const dedupedClaims = dedupeClaims(coverageSafeClaims);
  if (coverageSafeClaims.length !== llmClaims.length) {
    degradedModes.push(
      `extractor-${transcript.depositionId.toLowerCase()}-coverage-backfill`,
    );
    await logger?.(
      'debug',
      `Transcript ${transcript.depositionId}: coverage backfill added ${coverageSafeClaims.length - llmClaims.length} claim(s) for under-extracted answer sentences.`,
    );
  }
  await logger?.(
    'debug',
    `Transcript ${transcript.depositionId}: deduped ${coverageSafeClaims.length} raw claim(s) into ${dedupedClaims.length} unique claim(s).`,
  );

  return {
    claims: dedupedClaims,
    degradedModes: [...new Set(degradedModes)],
    stats: {
      chunks: chunks.length,
      repairedChunks,
      tokenGuardTriggered,
      mode: 'llm',
    },
  };
}
