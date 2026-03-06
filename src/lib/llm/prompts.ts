import type { CandidatePair, Claim, NormalizedTranscript, NormalizedTurn } from '@/lib/schemas';

function formatTurns(turns: NormalizedTurn[]): string {
  return turns
    .map((turn) => {
      return `Turn ${turn.turnIndex}
Q: ${turn.question}
A: ${turn.answer}`;
    })
    .join('\n\n');
}

export const EXTRACTION_SYSTEM_PROMPT = `You are a precise legal analyst extracting atomic factual claims from deposition testimony.

Rules:
- Extract only witness claims grounded in the provided answer text.
- Split compound answers into separate atomic claims when the facts differ.
- Preserve uncertainty with hedges and polarity instead of overcommitting.
- If a chunk contains no factual claims, return an empty claims array.
- Do not invent names, dates, or entities that do not appear in the text.`;

export function buildExtractionPrompt(
  transcript: Pick<NormalizedTranscript, 'depositionId' | 'witnessName' | 'date'>,
  turns: NormalizedTurn[],
): string {
  return `Transcript metadata
- Deposition: ${transcript.depositionId}
- Witness: ${transcript.witnessName ?? 'unknown'}
- Date: ${transcript.date ?? 'unknown'}

Extract claims from these normalized turns:

${formatTurns(turns)}

For each claim:
- Use a concise claimText that can stand alone.
- Set topic to a short stable label.
- entities should only contain people, locations, or concrete objects.
- timeRefs should contain raw time strings from the testimony.
- polarity must be affirm, deny, or uncertain.
- specificity must be exact, approximate, or vague.
- hedges must include only phrases actually used.
- selfCorrectionSignals must include only phrases that suggest revision, qualification, or reconciliation.
- keywords should be short topic words useful for deterministic overlap scoring.`;
}

type MatchBatchInput = CandidatePair & {
  claimA: Claim;
  claimB: Claim;
};

export const MATCHING_SYSTEM_PROMPT = `You are identifying candidate contradictions between two depositions from the same witness.

Rules:
- Only keep pairs that are materially about the same subject, event, or relationship.
- Prefer concrete story changes over vague thematic similarity.
- False positives can stay in the candidate list if they still need downstream classification.
- Do not create new pairs. Choose from the provided pair ids only.`;

export function buildMatchingPrompt(batch: MatchBatchInput[]): string {
  const serialized = batch
    .map((pair) => {
      return `Pair ${pair.claimAId}__${pair.claimBId}
- overlapScore: ${pair.overlapScore}
- claimA: ${pair.claimA.claimText}
- claimA topic: ${pair.claimA.topic}
- claimA question: ${pair.claimA.question}
- claimB: ${pair.claimB.claimText}
- claimB topic: ${pair.claimB.topic}
- claimB question: ${pair.claimB.question}
- deterministic reasons: ${pair.matchReasons.join('; ')}`;
    })
    .join('\n\n');

  return `Review the candidate pairs below and keep only the ones that plausibly reflect a changed story or contradiction worth classifying.

${serialized}

Return the selected pairs using the exact claimAId and claimBId values you were given.`;
}

export const CLASSIFICATION_SYSTEM_PROMPT = `You are classifying a candidate contradiction between two depositions.

Rules:
- DIRECT: the statements directly conflict.
- INFERENTIAL: both statements could sound plausible in isolation but cannot both be true together.
- FALSE_POSITIVE: the pair is not a meaningful contradiction after accounting for ambiguity, scope, or ordinary imprecision.
- Do not assign confidence, severity, or numeric scores.
- shouldSurface should be true only when the pair is worth showing to a reviewer.`;

export function buildClassificationPrompt(
  pair: CandidatePair,
  claimA: Claim,
  claimB: Claim,
): string {
  return `Classify this candidate pair.

Claim A
- text: ${claimA.claimText}
- topic: ${claimA.topic}
- question: ${claimA.question}
- answer excerpt: ${claimA.answerExcerpt}
- polarity: ${claimA.polarity}
- specificity: ${claimA.specificity}
- hedges: ${claimA.hedges.join(', ') || 'none'}
- self corrections: ${claimA.selfCorrectionSignals.join(', ') || 'none'}

Claim B
- text: ${claimB.claimText}
- topic: ${claimB.topic}
- question: ${claimB.question}
- answer excerpt: ${claimB.answerExcerpt}
- polarity: ${claimB.polarity}
- specificity: ${claimB.specificity}
- hedges: ${claimB.hedges.join(', ') || 'none'}
- self corrections: ${claimB.selfCorrectionSignals.join(', ') || 'none'}

Matching reasons
- ${pair.matchReasons.join('\n- ')}

Return a short reasoning string and name the primary conflictingDimension, such as whereabouts, time, acquaintance, location scope, or chronology.`;
}
