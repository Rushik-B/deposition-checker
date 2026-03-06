import type { Specificity } from '@/lib/schemas';

export function mapSpecificity(level: Specificity): number {
  switch (level) {
    case 'exact':
      return 1;
    case 'approximate':
      return 0.6;
    case 'vague':
      return 0.3;
  }
}

export function inferSpecificity(text: string): Specificity {
  const normalized = text.toLowerCase();

  if (
    /\b\d{1,2}(:\d{2})?\s?(am|pm)\b/.test(normalized) ||
    /\bmidnight\b|\bnoon\b/.test(normalized) ||
    /\bnovember\b|\bjanuary\b|\bfebruary\b|\bmarch\b|\bapril\b|\bmay\b|\bjune\b|\bjuly\b|\baugust\b|\bseptember\b|\boctober\b|\bdecember\b/.test(
      normalized,
    )
  ) {
    return 'exact';
  }

  if (/\baround\b|\babout\b|\bmaybe\b|\bapproximately\b|\broughly\b/.test(normalized)) {
    return 'approximate';
  }

  return 'vague';
}
