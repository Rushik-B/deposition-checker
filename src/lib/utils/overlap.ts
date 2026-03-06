import type { Claim } from '@/lib/schemas';

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'did',
  'do',
  'for',
  'had',
  'have',
  'i',
  'in',
  'is',
  'it',
  'me',
  'my',
  'of',
  'on',
  'or',
  'that',
  'the',
  'to',
  'was',
  'were',
  'with',
  'you',
]);

function normalizeToken(token: string): string {
  return token.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
}

export function tokenize(text: string): string[] {
  return text
    .split(/\s+/)
    .map(normalizeToken)
    .filter((token) => token && !STOP_WORDS.has(token));
}

export function jaccard(a: string[], b: string[]): number {
  const setA = new Set(a.map(normalizeToken).filter(Boolean));
  const setB = new Set(b.map(normalizeToken).filter(Boolean));

  if (setA.size === 0 && setB.size === 0) {
    return 1;
  }

  if (setA.size === 0 || setB.size === 0) {
    return 0;
  }

  const intersection = [...setA].filter((value) => setB.has(value)).length;
  const union = new Set([...setA, ...setB]).size;
  return intersection / union;
}

export function computeTopicOverlap(
  claimA: Pick<Claim, 'topic' | 'entities' | 'keywords' | 'claimText'>,
  claimB: Pick<Claim, 'topic' | 'entities' | 'keywords' | 'claimText'>,
): number {
  const topicA = normalizeToken(claimA.topic);
  const topicB = normalizeToken(claimB.topic);
  const topicMatch = topicA && topicB ? (topicA === topicB ? 1 : topicA.includes(topicB) || topicB.includes(topicA) ? 0.6 : 0) : 0;
  const entityScore = jaccard(claimA.entities, claimB.entities);
  const keywordScore = jaccard(
    claimA.keywords.length > 0 ? claimA.keywords : tokenize(claimA.claimText),
    claimB.keywords.length > 0 ? claimB.keywords : tokenize(claimB.claimText),
  );

  return Number((0.5 * topicMatch + 0.3 * entityScore + 0.2 * keywordScore).toFixed(4));
}
