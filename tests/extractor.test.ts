import { describe, expect, it } from 'vitest';

import { extractClaims } from '@/lib/pipeline/extractor';
import { normalizeTranscript } from '@/lib/pipeline/normalizer';

async function extractClaimsInHeuristicMode(rawTranscript: string) {
  const originalGoogleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const originalAnthropicKey = process.env.ANTHROPIC_API_KEY;

  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;

  try {
    return await extractClaims(normalizeTranscript(rawTranscript, 'A'));
  } finally {
    if (originalGoogleKey === undefined) {
      delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    } else {
      process.env.GOOGLE_GENERATIVE_AI_API_KEY = originalGoogleKey;
    }

    if (originalAnthropicKey === undefined) {
      delete process.env.ANTHROPIC_API_KEY;
    } else {
      process.env.ANTHROPIC_API_KEY = originalAnthropicKey;
    }
  }
}

describe('extractClaims date linkage', () => {
  it('carries an explicit event date into an immediately following referential turn', async () => {
    const transcript = `Deposition of Jane Roe - January 5, 2024

Q: We discussed the site visit on May 4th, 2022. Do you remember that visit?
A: Yes, I do.

Q: How did you travel there that day?
A: I took the train.`;

    const result = await extractClaimsInHeuristicMode(transcript);
    const travelClaim = result.claims.find((claim) => claim.claimText.includes('I took the train'));

    expect(travelClaim?.dateRefs).toContain('2022-05-04');
  });

  it('does not blindly leak a prior date into an unrelated later turn', async () => {
    const transcript = `Deposition of Jane Roe - January 5, 2024

Q: Where were you on May 4th, 2022?
A: I was at the conference center from 9:00 AM until 5:00 PM reviewing the contract package with the full operations team.

Q: What is your current title?
A: Director of Operations.`;

    const result = await extractClaimsInHeuristicMode(transcript);
    const titleClaim = result.claims.find((claim) =>
      claim.claimText.includes('Director of Operations'),
    );

    expect(titleClaim?.dateRefs ?? []).toEqual([]);
  });
});
