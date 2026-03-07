import { describe, expect, it } from 'vitest';

import type { Claim } from '@/lib/schemas';
import { matchClaims } from '@/lib/pipeline/matcher';

function buildClaim(overrides: Partial<Claim>): Claim {
  return {
    id: 'claim-a',
    depositionId: 'A',
    turnIndex: 0,
    question: 'Default question?',
    answerExcerpt: 'Default answer excerpt.',
    claimText: 'Default claim text.',
    topic: 'general testimony',
    entities: [],
    timeRefs: [],
    dateRefs: [],
    polarity: 'affirm',
    specificity: 'exact',
    hedges: [],
    selfCorrectionSignals: [],
    keywords: [],
    ...overrides,
  };
}

describe('matchClaims', () => {
  it('keeps semantically linked claims when they share strong content terms even without topic alignment', async () => {
    const claimA = buildClaim({
      id: 'claim-a',
      claimText:
        'I had my assistant order a custom signature stamp because I could not write and could not hold a pen.',
      answerExcerpt:
        'I had my assistant order a custom signature stamp for me so I could authorize daily log forms.',
      topic: 'physical ability',
      keywords: ['signature', 'stamp', 'write', 'pen'],
    });

    const claimB = buildClaim({
      id: 'claim-b',
      depositionId: 'B',
      claimText:
        'That is my signature on the approval form, and I signed it with my fountain pen.',
      answerExcerpt:
        "That's my signature on the approval. I remember signing it with my fountain pen.",
      topic: 'document authentication',
      keywords: ['signature', 'approval', 'signed', 'pen'],
    });

    const result = await matchClaims([claimA], [claimB]);

    expect(result.degradedModes).toContain('matcher-deterministic-fallback');
    expect(result.pairs).toHaveLength(1);
    expect(result.pairs[0].matchReasons).toEqual(
      expect.arrayContaining([expect.stringContaining('shared content terms')]),
    );
  });
});
