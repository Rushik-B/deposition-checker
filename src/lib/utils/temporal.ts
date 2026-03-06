import type { Claim } from '@/lib/schemas';

function normalizeHour(hour: number, meridiem: string | null): number {
  if (!meridiem) {
    if (hour === 12) {
      return 12;
    }

    return hour < 12 ? hour + 12 : hour;
  }

  const lower = meridiem.toLowerCase();
  if (lower === 'am') {
    return hour === 12 ? 0 : hour;
  }

  return hour === 12 ? 12 : hour + 12;
}

export function parseTimeRef(ref: string): number | null {
  const normalized = ref.trim().toLowerCase();

  if (!normalized) {
    return null;
  }

  if (normalized.includes('midnight')) {
    return 24;
  }

  if (normalized.includes('noon')) {
    return 12;
  }

  const timeMatch = normalized.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  if (!timeMatch) {
    return null;
  }

  const hour = Number(timeMatch[1]);
  const minutes = timeMatch[2] ? Number(timeMatch[2]) / 60 : 0;

  if (Number.isNaN(hour) || hour > 24) {
    return null;
  }

  return normalizeHour(hour, timeMatch[3] ?? null) + minutes;
}

export function computeTemporalConflict(claimA: Pick<Claim, 'timeRefs'>, claimB: Pick<Claim, 'timeRefs'>): number {
  const parsedA = claimA.timeRefs.map(parseTimeRef).find((value) => value !== null);
  const parsedB = claimB.timeRefs.map(parseTimeRef).find((value) => value !== null);

  if (parsedA === undefined || parsedB === undefined || parsedA === null || parsedB === null) {
    return 0;
  }

  const difference = Math.abs(parsedA - parsedB);
  if (difference <= 0.25) {
    return 0;
  }

  return Math.min(difference / 3, 1);
}

export function parseDepositionDate(value: string): Date | null {
  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const timestamp = Date.parse(normalized);
  if (Number.isNaN(timestamp)) {
    return null;
  }

  return new Date(timestamp);
}

export function computeGapDays(dateA: string | null, dateB: string | null): number | null {
  if (!dateA || !dateB) {
    return null;
  }

  const parsedA = parseDepositionDate(dateA);
  const parsedB = parseDepositionDate(dateB);

  if (!parsedA || !parsedB) {
    return null;
  }

  const milliseconds = Math.abs(parsedA.getTime() - parsedB.getTime());
  return Math.round(milliseconds / (1000 * 60 * 60 * 24));
}
