import { describe, expect, it } from 'vitest';

import {
  createAnalysisMarkdownFilename,
  formatAnalysisMarkdown,
} from '@/lib/analysis-markdown';
import type { AnalyzeResponse } from '@/lib/schemas';

const sampleResults: AnalyzeResponse = {
  contradictions: [
    {
      id: 'contradiction-1',
      type: 'DIRECT',
      severity: 'HIGH',
      confidence: 0.91,
      reasoning: 'The witness gave two incompatible locations for the same evening.',
      conflictingDimension: 'whereabouts',
      matchReasons: ['shared topic: location', 'opposing factual statements'],
      claimA: {
        id: 'claim-a',
        depositionId: 'A',
        turnIndex: 4,
        question: 'Where were you on March 14?',
        answerExcerpt: 'I stayed at home all night.',
        claimText: 'I was at home all night.',
        topic: 'whereabouts',
        entities: ['Jordan Reed'],
        timeRefs: ['March 14'],
        dateRefs: ['03-14'],
        polarity: 'affirm',
        specificity: 'exact',
        hedges: [],
        selfCorrectionSignals: [],
        keywords: ['home', 'night'],
      },
      claimB: {
        id: 'claim-b',
        depositionId: 'B',
        turnIndex: 7,
        question: 'Where were you that night?',
        answerExcerpt: 'I was at the warehouse until midnight.',
        claimText: 'I was at the warehouse until midnight.',
        topic: 'whereabouts',
        entities: ['Jordan Reed'],
        timeRefs: ['midnight'],
        dateRefs: [],
        polarity: 'affirm',
        specificity: 'exact',
        hedges: [],
        selfCorrectionSignals: [],
        keywords: ['warehouse', 'midnight'],
      },
      scoreBreakdown: {
        base: 0.72,
        topicAlignment: {
          signal: 1,
          contribution: 0.12,
        },
        specificity: {
          signal: 1,
          contribution: 0.08,
        },
        temporalConflict: {
          signal: 0.9,
          contribution: 0.09,
        },
        hedgePenalty: {
          signal: 0,
          contribution: 0,
        },
        selfCorrectionPenalty: {
          signal: 0,
          contribution: 0,
        },
        depositionGapPenalty: {
          signal: 0.1,
          contribution: -0.02,
        },
        asymmetricSpecificityPenalty: {
          signal: 0,
          contribution: 0,
        },
        rawScore: 0.99,
        confidence: 0.91,
      },
    },
  ],
  meta: {
    counts: {
      transcriptATurns: 18,
      transcriptBTurns: 20,
      claimsA: 15,
      claimsB: 17,
      candidatePairs: 12,
      surfacedPairs: 1,
    },
    timingsMs: {
      normalize: 34,
      extract: 420,
      match: 188,
      classify: 236,
      score: 7,
      total: 885,
    },
    degradedModes: ['classifier-heuristic-fallback'],
    provider: 'anthropic',
    witnessName: 'Jordan Reed',
    depositionDates: {
      A: '2025-03-14',
      B: '2025-05-21',
    },
  },
};

describe('analysis markdown formatter', () => {
  it('formats a readable markdown report with findings and metadata', () => {
    const markdown = formatAnalysisMarkdown(sampleResults, {
      generatedAt: new Date('2026-03-06T18:24:00.000Z'),
    });

    expect(markdown).toContain('# Deposition Analysis Report');
    expect(markdown).toContain('Generated: March 6, 2026');
    expect(markdown).toContain('| Surfaced contradictions | 1 |');
    expect(markdown).toContain('## Degraded Modes');
    expect(markdown).toContain('### 1. Direct contradiction');
    expect(markdown).toContain('#### Deposition A');
    expect(markdown).toContain('#### Deposition B');
    expect(markdown).toContain('Final confidence: 91%');
  });

  it('builds a stable download filename from the witness name', () => {
    expect(
      createAnalysisMarkdownFilename(
        sampleResults,
        new Date('2026-03-06T18:24:00.000Z'),
      ),
    ).toBe('jordan-reed-deposition-analysis-2026-03-06.md');
  });

  it('handles analyses with no surfaced contradictions', () => {
    const markdown = formatAnalysisMarkdown(
      {
        ...sampleResults,
        contradictions: [],
        meta: {
          ...sampleResults.meta,
          counts: {
            ...sampleResults.meta.counts,
            surfacedPairs: 0,
          },
          degradedModes: [],
        },
      },
      {
        generatedAt: new Date('2026-03-06T18:24:00.000Z'),
      },
    );

    expect(markdown).toContain('## Findings');
    expect(markdown).toContain(
      'No contradictions crossed the surfacing threshold for this run.',
    );
  });
});
