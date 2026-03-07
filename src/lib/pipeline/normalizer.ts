import {
  type DepositionId,
  type NormalizedTranscript,
  type NormalizedTurn,
  normalizedTranscriptSchema,
} from '@/lib/schemas';
import { parseDepositionDate } from '@/lib/utils/temporal';

const DATE_PATTERN =
  /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\b/i;
const QA_LINE_PATTERN = /^(Q|A):\s*/i;
const MAX_PREAMBLE_LINES = 60;

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function extractPreambleLines(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const preamble: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }

    if (QA_LINE_PATTERN.test(trimmed)) {
      break;
    }

    preamble.push(trimmed);

    if (preamble.length >= MAX_PREAMBLE_LINES) {
      break;
    }
  }

  return preamble;
}

function extractHeader(preambleLines: string[]): string | null {
  return (
    preambleLines.find((line) => /\bdeposition of\b/i.test(line)) ??
    preambleLines.find(Boolean) ??
    null
  );
}

function normalizeNameToken(token: string): string {
  if (!/[A-Za-z]/.test(token)) {
    return token;
  }

  if (/^(?:[A-Z]\.)+$/.test(token) || /^[IVXLCDM]+$/i.test(token)) {
    return token.toUpperCase();
  }

  return token.toLowerCase().replace(/(^|[-'])[a-z]/g, (match) => match.toUpperCase());
}

function normalizeWitnessName(value: string): string {
  if (/[a-z]/.test(value)) {
    return value;
  }

  return value
    .split(/\s+/)
    .map(normalizeNameToken)
    .join(' ');
}

function cleanWitnessCandidate(value: string): string | null {
  let cleaned = normalizeWhitespace(value).replace(
    /\s*\((?:vol(?:ume)?\.?)\s*[^)]*\)\s*$/i,
    '',
  );

  const dateMatch = cleaned.match(DATE_PATTERN);
  if (dateMatch && dateMatch.index !== undefined) {
    cleaned = cleaned.slice(0, dateMatch.index);
  }

  cleaned = cleaned.replace(/(?:\s*[-—:,;])+\s*$/, '').trim();
  return cleaned ? normalizeWitnessName(cleaned) : null;
}

function extractWitnessName(preambleLines: string[]): string | null {
  for (const line of preambleLines) {
    const match =
      line.match(/\bdeposition of\s+(.+)$/i) ??
      line.match(/\bdeponent\s*:\s*(.+)$/i) ??
      line.match(/\bwitness\s*:\s*(.+)$/i);

    if (!match?.[1]) {
      continue;
    }

    const witnessName = cleanWitnessCandidate(match[1]);
    if (witnessName) {
      return witnessName;
    }
  }

  return null;
}

function extractDate(preambleLines: string[]): string | null {
  for (const line of preambleLines) {
    const labeledDate = line.match(/\bdate\s*:\s*(.+)$/i)?.[1];
    const candidate = labeledDate ?? line.match(DATE_PATTERN)?.[0] ?? null;
    const parsed = candidate ? parseDepositionDate(candidate) : null;

    if (parsed) {
      return parsed.toISOString().slice(0, 10);
    }
  }

  return null;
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
  const preambleLines = extractPreambleLines(rawTranscript);
  const header = extractHeader(preambleLines);
  const witnessName = extractWitnessName(preambleLines);
  const date = extractDate(preambleLines);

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
