export type TranscriptUploadCandidate = {
  name: string;
  type: string;
};

const ACCEPTED_AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
] as const;

const AUDIO_EXTENSION_TO_MEDIA_TYPE = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/x-m4a',
  '.aac': 'audio/aac',
} as const;

const ACCEPTED_AUDIO_EXTENSIONS = Object.keys(AUDIO_EXTENSION_TO_MEDIA_TYPE);
const ACCEPTED_TEXT_EXTENSIONS = ['.txt'] as const;

export const TRANSCRIPT_UPLOAD_ACCEPT = [
  '.txt',
  ...ACCEPTED_AUDIO_EXTENSIONS,
  'text/plain',
  ...ACCEPTED_AUDIO_TYPES,
].join(',');

export const TRANSCRIPT_UPLOAD_FORMATS_LABEL = '.txt, MP3, WAV, M4A, and AAC';

function hasAcceptedExtension(
  fileName: string,
  extensions: readonly string[],
): boolean {
  const lowerCaseName = fileName.toLowerCase();
  return extensions.some((extension) => lowerCaseName.endsWith(extension));
}

export function isPlainTextTranscriptFile(
  file: TranscriptUploadCandidate,
): boolean {
  return file.type === 'text/plain' || hasAcceptedExtension(file.name, ACCEPTED_TEXT_EXTENSIONS);
}

export function isSupportedAudioTranscriptFile(
  file: TranscriptUploadCandidate,
): boolean {
  return (
    ACCEPTED_AUDIO_TYPES.includes(file.type as (typeof ACCEPTED_AUDIO_TYPES)[number]) ||
    hasAcceptedExtension(file.name, ACCEPTED_AUDIO_EXTENSIONS)
  );
}

export function getTranscriptUploadKind(
  file: TranscriptUploadCandidate,
): 'audio' | 'text' | 'unsupported' {
  if (isPlainTextTranscriptFile(file)) {
    return 'text';
  }

  if (isSupportedAudioTranscriptFile(file)) {
    return 'audio';
  }

  return 'unsupported';
}

export function getAudioTranscriptMediaType(
  file: TranscriptUploadCandidate,
): string | null {
  if (ACCEPTED_AUDIO_TYPES.includes(file.type as (typeof ACCEPTED_AUDIO_TYPES)[number])) {
    return file.type;
  }

  const lowerCaseName = file.name.toLowerCase();
  const matchedEntry = Object.entries(AUDIO_EXTENSION_TO_MEDIA_TYPE).find(([extension]) =>
    lowerCaseName.endsWith(extension),
  );

  return matchedEntry?.[1] ?? null;
}

export function normalizeUploadedTranscriptText(value: string): string {
  return value.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}
