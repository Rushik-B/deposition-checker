import type { Claim, NormalizedTurn } from '@/lib/schemas';

export function estimateTokenCount(input: string): number {
  return Math.ceil(input.length / 4);
}

export function chunkTurns(
  turns: NormalizedTurn[],
  windowSize = 40,
  overlap = 5,
): NormalizedTurn[][] {
  if (turns.length <= windowSize) {
    return [turns];
  }

  const chunks: NormalizedTurn[][] = [];
  const step = Math.max(windowSize - overlap, 1);

  for (let index = 0; index < turns.length; index += step) {
    chunks.push(turns.slice(index, index + windowSize));
  }

  return chunks;
}

function normalizeClaimKey(claim: Claim): string {
  return `${claim.depositionId}:${claim.turnIndex}:${claim.claimText
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()}`;
}

export function dedupeClaims(claims: Claim[]): Claim[] {
  const seen = new Set<string>();
  const deduped: Claim[] = [];

  for (const claim of claims) {
    const key = normalizeClaimKey(claim);
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    deduped.push(claim);
  }

  return deduped;
}
