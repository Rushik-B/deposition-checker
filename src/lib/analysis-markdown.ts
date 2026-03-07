import type { AnalyzeResponse, ScoredContradiction } from '@/lib/schemas';

type FormatAnalysisMarkdownOptions = {
  generatedAt?: Date;
};

function formatDateLabel(value: string | null): string {
  if (!value) {
    return 'Unknown';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

function formatDateTimeLabel(value: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(value);
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function formatTypeLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function normalizeInline(value: string): string {
  return value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ');
}

function escapeTableCell(value: string): string {
  return normalizeInline(value).replace(/\|/g, '\\|');
}

function toBlockquote(value: string): string {
  const content = value.replace(/\r\n/g, '\n').trim();

  if (!content) {
    return '> Not available.';
  }

  return content
    .split('\n')
    .map((line) => `> ${line.trim() || ' '}`)
    .join('\n');
}

function formatClaimSection(
  label: string,
  claim: ScoredContradiction['claimA'] | ScoredContradiction['claimB'],
): string {
  return [
    `#### Deposition ${label}`,
    `Turn ${claim.turnIndex + 1}`,
    '',
    '**Question**',
    toBlockquote(claim.question),
    '',
    '**Surfaced claim**',
    toBlockquote(claim.claimText),
    '',
    '**Answer excerpt**',
    toBlockquote(claim.answerExcerpt),
  ].join('\n');
}

function formatContradiction(
  contradiction: ScoredContradiction,
  index: number,
): string {
  const breakdown = contradiction.scoreBreakdown;

  return [
    `### ${index}. ${formatTypeLabel(contradiction.type)} contradiction`,
    `**Confidence:** ${formatPercent(contradiction.confidence)}  `,
    `**Severity:** ${formatTypeLabel(contradiction.severity)}  `,
    `**Conflict dimension:** ${formatTypeLabel(contradiction.conflictingDimension)}  `,
    `**Reasoning:** ${normalizeInline(contradiction.reasoning)}`,
    '',
    '**Match reasons**',
    ...contradiction.matchReasons.map((reason) => `- ${normalizeInline(reason)}`),
    '',
    formatClaimSection('A', contradiction.claimA),
    '',
    formatClaimSection('B', contradiction.claimB),
    '',
    '**Score breakdown**',
    `- Base: ${breakdown.base.toFixed(2)}`,
    `- Topic alignment: ${breakdown.topicAlignment.contribution.toFixed(2)} (signal ${breakdown.topicAlignment.signal.toFixed(2)})`,
    `- Specificity: ${breakdown.specificity.contribution.toFixed(2)} (signal ${breakdown.specificity.signal.toFixed(2)})`,
    `- Temporal conflict: ${breakdown.temporalConflict.contribution.toFixed(2)} (signal ${breakdown.temporalConflict.signal.toFixed(2)})`,
    `- Hedge penalty: ${breakdown.hedgePenalty.contribution.toFixed(2)} (signal ${breakdown.hedgePenalty.signal.toFixed(2)})`,
    `- Self-correction penalty: ${breakdown.selfCorrectionPenalty.contribution.toFixed(2)} (signal ${breakdown.selfCorrectionPenalty.signal.toFixed(2)})`,
    `- Deposition gap penalty: ${breakdown.depositionGapPenalty.contribution.toFixed(2)} (signal ${breakdown.depositionGapPenalty.signal.toFixed(2)})`,
    `- Asymmetric specificity penalty: ${breakdown.asymmetricSpecificityPenalty.contribution.toFixed(2)} (signal ${breakdown.asymmetricSpecificityPenalty.signal.toFixed(2)})`,
    `- Raw score: ${breakdown.rawScore.toFixed(2)}`,
    `- Final confidence: ${formatPercent(breakdown.confidence)}`,
  ].join('\n');
}

export function createAnalysisMarkdownFilename(
  results: AnalyzeResponse,
  generatedAt: Date = new Date(),
): string {
  const witnessSlug = (results.meta.witnessName ?? 'analysis')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .toLowerCase();
  const baseName = witnessSlug || 'analysis';

  return `${baseName}-deposition-analysis-${generatedAt.toISOString().slice(0, 10)}.md`;
}

export function formatAnalysisMarkdown(
  results: AnalyzeResponse,
  options: FormatAnalysisMarkdownOptions = {},
): string {
  const generatedAt = options.generatedAt ?? new Date();
  const { counts, degradedModes, depositionDates, provider, timingsMs, witnessName } =
    results.meta;

  const sections: string[] = [
    '# Deposition Analysis Report',
    '',
    `Generated: ${formatDateTimeLabel(generatedAt)} UTC`,
    '',
    '## Overview',
    `- Witness: ${witnessName ? normalizeInline(witnessName) : 'Unknown'}`,
    `- Provider: ${formatTypeLabel(provider)}`,
    `- Deposition A date: ${formatDateLabel(depositionDates.A)}`,
    `- Deposition B date: ${formatDateLabel(depositionDates.B)}`,
    '',
    '## Summary',
    '| Metric | Value |',
    '| --- | ---: |',
    `| Claims from A | ${counts.claimsA} |`,
    `| Claims from B | ${counts.claimsB} |`,
    `| Candidate pairs | ${counts.candidatePairs} |`,
    `| Surfaced contradictions | ${counts.surfacedPairs} |`,
    `| Transcript A turns | ${counts.transcriptATurns} |`,
    `| Transcript B turns | ${counts.transcriptBTurns} |`,
    '',
    '## Pipeline Timings',
    '| Stage | Duration (ms) |',
    '| --- | ---: |',
    `| Normalize | ${timingsMs.normalize} |`,
    `| Extract | ${timingsMs.extract} |`,
    `| Match | ${timingsMs.match} |`,
    `| Classify | ${timingsMs.classify} |`,
    `| Score | ${timingsMs.score} |`,
    `| Total | ${timingsMs.total} |`,
  ];

  if (degradedModes.length) {
    sections.push(
      '',
      '## Degraded Modes',
      ...degradedModes.map((mode) => `- ${escapeTableCell(mode)}`),
    );
  }

  if (!results.contradictions.length) {
    sections.push(
      '',
      '## Findings',
      'No contradictions crossed the surfacing threshold for this run.',
    );

    return sections.join('\n');
  }

  sections.push('', '## Findings');

  results.contradictions.forEach((contradiction, index) => {
    sections.push('', formatContradiction(contradiction, index + 1));
  });

  return sections.join('\n');
}
