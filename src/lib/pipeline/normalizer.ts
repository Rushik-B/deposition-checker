import {
  type DepositionId,
  type NormalizedTranscript,
  type NormalizedTurn,
  normalizedTranscriptSchema,
} from '@/lib/schemas';
import { parseDepositionDate } from '@/lib/utils/temporal';

const DATE_PATTERN =
  /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\b/i;

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function extractHeader(text: string): string | null {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ?? null
  );
}

function extractWitnessName(header: string | null): string | null {
  if (!header) {
    return null;
  }

  const match = header.match(/deposition of\s+(.+?)(?:\s+[—-]\s+|$)/i);
  return match?.[1]?.trim() ?? null;
}

function extractDate(header: string | null): string | null {
  const dateMatch = header?.match(DATE_PATTERN)?.[0] ?? null;
  const parsed = dateMatch ? parseDepositionDate(dateMatch) : null;
  return parsed ? parsed.toISOString().slice(0, 10) : null;
}

function buildFallbackTurn(text: string): NormalizedTurn[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length <= 1) {
    return [];
  }

  return [
    {
      turnIndex: 0,
      question: 'Unstructured transcript',
      answer: normalizeWhitespace(lines.slice(1).join(' ')),
      rawText: normalizeWhitespace(lines.slice(1).join(' ')),
      lineStart: 2,
      lineEnd: lines.length,
    },
  ];
}

export function normalizeTranscript(
  rawTranscript: string,
  depositionId: DepositionId,
): NormalizedTranscript {
  const degradedModes: string[] = [];
  const lines = rawTranscript.split(/\r?\n/);
  const header = extractHeader(rawTranscript);
  const witnessName = extractWitnessName(header);
  const date = extractDate(header);

  if (!witnessName) {
    degradedModes.push(`normalizer-${depositionId.toLowerCase()}-missing-witness`);
  }

  if (!date) {
    degradedModes.push(`normalizer-${depositionId.toLowerCase()}-missing-date`);
  }

  const turns: NormalizedTurn[] = [];
  let currentQuestion = '';
  let currentAnswer = '';
  let questionLineStart: number | null = null;
  let answerLineStart: number | null = null;

  const flushTurn = (lineEnd: number) => {
    if (!currentQuestion && !currentAnswer) {
      return;
    }

    turns.push({
      turnIndex: turns.length,
      question: normalizeWhitespace(currentQuestion),
      answer: normalizeWhitespace(currentAnswer),
      rawText: normalizeWhitespace(`Q: ${currentQuestion}\nA: ${currentAnswer}`),
      lineStart: questionLineStart,
      lineEnd,
    });

    currentQuestion = '';
    currentAnswer = '';
    questionLineStart = null;
    answerLineStart = null;
  };

  lines.forEach((line, lineIndex) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }

    const questionMatch = trimmed.match(/^Q:\s*(.*)$/i);
    if (questionMatch) {
      if (currentAnswer) {
        flushTurn(lineIndex);
      }

      currentQuestion = questionMatch[1];
      questionLineStart = lineIndex + 1;
      answerLineStart = null;
      return;
    }

    const answerMatch = trimmed.match(/^A:\s*(.*)$/i);
    if (answerMatch) {
      currentAnswer = answerMatch[1];
      answerLineStart = lineIndex + 1;
      return;
    }

    if (answerLineStart !== null) {
      currentAnswer = `${currentAnswer} ${trimmed}`.trim();
      return;
    }

    if (questionLineStart !== null) {
      currentQuestion = `${currentQuestion} ${trimmed}`.trim();
    }
  });

  if (currentQuestion || currentAnswer) {
    flushTurn(lines.length);
  }

  if (turns.length === 0) {
    degradedModes.push(`normalizer-${depositionId.toLowerCase()}-fallback-single-turn`);
    turns.push(...buildFallbackTurn(rawTranscript));
  }

  return normalizedTranscriptSchema.parse({
    depositionId,
    header,
    witnessName,
    date,
    turns,
    degradedModes,
  });
}
