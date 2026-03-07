import { describe, expect, it, vi } from 'vitest';

const mockGenerateStructuredOutput = vi.fn();

vi.mock('@/lib/llm/model', () => ({
  hasConfiguredAnalysisModel: () => true,
}));

vi.mock('@/lib/llm/structured', () => ({
  generateStructuredOutput: (options: unknown) => mockGenerateStructuredOutput(options),
}));

import { extractClaims } from '@/lib/pipeline/extractor';
import { normalizeTranscript } from '@/lib/pipeline/normalizer';

describe('extractClaims coverage backfill', () => {
  it('backfills uncovered factual sentences when the LLM under-extracts a long answer', async () => {
    mockGenerateStructuredOutput.mockResolvedValueOnce({
      repaired: false,
      output: {
        claims: [
          {
            turnIndex: 0,
            answerExcerpt:
              'I was in a hard cast from my knuckles to my elbow until mid-March 2022.',
            claimText:
              'The witness was in a hard cast from his knuckles to his elbow until mid-March 2022.',
            topic: 'physical ability',
            entities: [],
            timeRefs: [],
            dateRefs: ['2022-03-15'],
            polarity: 'affirm',
            specificity: 'exact',
            hedges: [],
            selfCorrectionSignals: [],
            keywords: ['cast', 'march', 'wrist'],
          },
        ],
      },
    });

    const transcript = normalizeTranscript(
      `Deposition of Arthur Pendelton - March 14, 2023

Q: I’m sorry to hear that. Did that affect your work?
A: Tremendously. I was in a hard cast from my knuckles to my elbow until mid-March 2022. I couldn’t even hold a pen. I actually had my assistant order a custom signature stamp for me so I could authorize daily log forms. It was a nightmare.`,
      'A',
    );

    const result = await extractClaims(transcript);

    expect(result.degradedModes).toContain('extractor-a-coverage-backfill');
    expect(
      result.claims.some((claim) =>
        claim.claimText.includes('custom signature stamp'),
      ),
    ).toBe(true);
    expect(
      result.claims.some((claim) => claim.claimText.includes("couldn’t even hold a pen")),
    ).toBe(true);
  });
});
