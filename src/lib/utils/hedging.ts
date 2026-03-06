const HEDGE_WEIGHTS = new Map<string, number>([
  ["i don't remember", 1],
  ["i do not remember", 1],
  ["i'm not sure", 1],
  ['i am not sure', 1],
  ['maybe', 0.7],
  ['might have', 0.7],
  ['might', 0.7],
  ['i think', 0.7],
  ['around', 0.4],
  ['about', 0.4],
  ['roughly', 0.4],
]);

export function extractHedges(text: string): string[] {
  const normalized = text.toLowerCase();
  return [...HEDGE_WEIGHTS.keys()].filter((phrase) => normalized.includes(phrase));
}

export function computeHedgeScore(hedges: string[]): number {
  if (hedges.length === 0) {
    return 0;
  }

  return hedges.reduce((max, hedge) => {
    return Math.max(max, HEDGE_WEIGHTS.get(hedge.toLowerCase()) ?? 0);
  }, 0);
}
