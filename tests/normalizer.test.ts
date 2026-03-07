import { describe, expect, it } from 'vitest';

import { normalizeTranscript } from '@/lib/pipeline/normalizer';

describe('normalizeTranscript metadata extraction', () => {
  it('extracts witness name and date from a one-line header', () => {
    const transcript = normalizeTranscript(
      `Deposition of Marcus Webb - March 14, 2023

Q: Where were you?
A: At home.`,
      'A',
    );

    expect(transcript.header).toBe('Deposition of Marcus Webb - March 14, 2023');
    expect(transcript.witnessName).toBe('Marcus Webb');
    expect(transcript.date).toBe('2023-03-14');
    expect(transcript.degradedModes).toEqual([]);
  });

  it('extracts metadata from a multiline court caption with all-caps witness names', () => {
    const transcript = normalizeTranscript(
      `IN THE UNITED STATES DISTRICT COURT
SOUTHERN DISTRICT OF NEW YORK
Case No. 22-CV-8849
DEPOSITION OF ELIAS THORNE
DATE: February 14, 2023

Q: State your name.
A: Elias Thorne.`,
      'A',
    );

    expect(transcript.header).toBe('DEPOSITION OF ELIAS THORNE');
    expect(transcript.witnessName).toBe('Elias Thorne');
    expect(transcript.date).toBe('2023-02-14');
    expect(transcript.degradedModes).toEqual([]);
  });

  it('strips volume suffixes from deposition witness names', () => {
    const transcript = normalizeTranscript(
      `IN THE UNITED STATES DISTRICT COURT
SOUTHERN DISTRICT OF NEW YORK
DEPOSITION OF ELIAS THORNE (Vol. II)
DATE: November 8, 2023

Q: Are you still under oath?
A: Yes.`,
      'B',
    );

    expect(transcript.header).toBe('DEPOSITION OF ELIAS THORNE (Vol. II)');
    expect(transcript.witnessName).toBe('Elias Thorne');
    expect(transcript.date).toBe('2023-11-08');
    expect(transcript.degradedModes).toEqual([]);
  });
});
