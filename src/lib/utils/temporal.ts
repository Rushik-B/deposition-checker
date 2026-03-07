import type { Claim } from '@/lib/schemas';

/* ------------------------------------------------------------------ */
/*  Date-reference extraction and overlap                             */
/* ------------------------------------------------------------------ */

const MONTH_MAP: Record<string, string> = {
  january: '01', february: '02', march: '03', april: '04',
  may: '05', june: '06', july: '07', august: '08',
  september: '09', october: '10', november: '11', december: '12',
};

/**
 * Matches date-like references in testimony text and normalises them to
 * "YYYY-MM-DD" (when year is present) or "MM-DD" (when only month+day).
 *
 * Patterns handled:
 *  - "March 1st, 2022", "October 7th", "April 12"
 *  - "May 4th, 2022", "May 4"
 *  - "10/7/2022", "3/1/22"
 */
const LONG_DATE_RE =
  /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/gi;
const NUMERIC_DATE_RE = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/g;
const DATE_RANGE_RE =
  /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:st|nd|rd|th)?\s+(?:through|thru|to|until)\s+(?:the\s+)?(?:(January|February|March|April|May|June|July|August|September|October|November|December)\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/gi;

function padTwo(n: number): string {
  return n.toString().padStart(2, '0');
}

function normaliseDateMatch(month: string, day: number, year: number | null): string {
  const mm = MONTH_MAP[month.toLowerCase()] ?? padTwo(new Date(`${month} 1`).getMonth() + 1);
  const dd = padTwo(day);
  return year ? `${year}-${mm}-${dd}` : `${mm}-${dd}`;
}

const MAX_RANGE_DAYS = 90;

function expandDateRange(
  startMonth: string,
  startDay: number,
  endMonth: string | null,
  endDay: number,
  year: number | null,
): string[] {
  const sm = MONTH_MAP[startMonth.toLowerCase()];
  const em = endMonth ? MONTH_MAP[endMonth.toLowerCase()] : sm;
  if (!sm || !em) return [];

  const refYear = year ?? 2000;
  const start = new Date(refYear, parseInt(sm) - 1, startDay);
  const end = new Date(refYear, parseInt(em) - 1, endDay);
  if (end < start) return [];

  const dates: string[] = [];
  const cursor = new Date(start);
  for (let i = 0; cursor <= end && i < MAX_RANGE_DAYS; i++) {
    const mm = padTwo(cursor.getMonth() + 1);
    const dd = padTwo(cursor.getDate());
    dates.push(year ? `${year}-${mm}-${dd}` : `${mm}-${dd}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

export function extractDateRefs(text: string): string[] {
  const refs = new Set<string>();

  for (const m of text.matchAll(DATE_RANGE_RE)) {
    const startMonth = m[1];
    const startDay = parseInt(m[2], 10);
    const endMonth = m[3] || null;
    const endDay = parseInt(m[4], 10);
    const year = m[5] ? parseInt(m[5], 10) : null;
    for (const ref of expandDateRange(startMonth, startDay, endMonth, endDay, year)) {
      refs.add(ref);
    }
  }

  for (const m of text.matchAll(LONG_DATE_RE)) {
    const month = m[1];
    const day = parseInt(m[2], 10);
    const year = m[3] ? parseInt(m[3], 10) : null;
    refs.add(normaliseDateMatch(month, day, year));
  }

  for (const m of text.matchAll(NUMERIC_DATE_RE)) {
    const month = parseInt(m[1], 10);
    const day = parseInt(m[2], 10);
    let year = parseInt(m[3], 10);
    if (year < 100) year += 2000;
    refs.add(`${year}-${padTwo(month)}-${padTwo(day)}`);
  }

  return [...refs];
}

/**
 * Returns 1 when at least one normalised date ref is shared, 0 otherwise.
 */
export function computeDateOverlap(
  claimA: Pick<Claim, 'dateRefs'>,
  claimB: Pick<Claim, 'dateRefs'>,
): number {
  if (claimA.dateRefs.length === 0 || claimB.dateRefs.length === 0) return 0;
  const setB = new Set(claimB.dateRefs);
  // Two-pass: exact match, then month-day suffix match for year-absent refs.
  for (const ref of claimA.dateRefs) {
    if (setB.has(ref)) return 1;
    // "2022-05-04" should match "05-04"
    const suffix = ref.length === 10 ? ref.slice(5) : ref;
    for (const other of claimB.dateRefs) {
      const otherSuffix = other.length === 10 ? other.slice(5) : other;
      if (suffix === otherSuffix) return 1;
    }
  }
  return 0;
}

/**
 * Returns true when both claims carry date refs and NONE of them overlap.
 * This is a strong anti-signal: the claims refer to different calendar dates.
 */
export function datesConflict(
  claimA: Pick<Claim, 'dateRefs'>,
  claimB: Pick<Claim, 'dateRefs'>,
): boolean {
  if (claimA.dateRefs.length === 0 || claimB.dateRefs.length === 0) return false;
  return computeDateOverlap(claimA, claimB) === 0;
}

/* ------------------------------------------------------------------ */
/*  Time-of-day parsing (original)                                    */
/* ------------------------------------------------------------------ */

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
