import { describe, expect, it } from 'vitest';

import {
  SAMPLE_TRANSCRIPT_A,
  SAMPLE_TRANSCRIPT_B,
} from '@/lib/example-transcripts';
import { analyzeTranscripts } from '@/lib/pipeline/analyze';

describe('analyzeTranscripts', () => {
  it('returns scored contradictions in deterministic fallback mode', async () => {
    const response = await analyzeTranscripts({
      transcriptA: SAMPLE_TRANSCRIPT_A,
      transcriptB: SAMPLE_TRANSCRIPT_B,
    });

    expect(response.meta.degradedModes).toEqual(
      expect.arrayContaining([
        'extractor-a-heuristic-fallback',
        'extractor-b-heuristic-fallback',
        'matcher-deterministic-fallback',
        'classifier-heuristic-fallback',
      ]),
    );

    expect(response.contradictions.length).toBeGreaterThan(0);
    expect(
      response.contradictions.some(
        (item) =>
          item.type === 'DIRECT' &&
          item.conflictingDimension === 'whereabouts',
      ),
    ).toBe(true);
    expect(
      response.contradictions.some((item) => item.type === 'FALSE_POSITIVE'),
    ).toBe(true);
  });
});
