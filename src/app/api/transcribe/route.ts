import { generateText } from 'ai';

import {
  getTranscriptionModel,
  getTranscriptionModelId,
  hasConfiguredTranscriptionModel,
} from '@/lib/llm/model';
import { createServerLogger, errorMetadata } from '@/lib/server/logger';
import { transcriptUploadResponseSchema } from '@/lib/schemas';
import {
  getAudioTranscriptMediaType,
  getTranscriptUploadKind,
  normalizeUploadedTranscriptText,
} from '@/lib/transcript-upload';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const requestId = crypto.randomUUID().slice(0, 8);
  const logger = createServerLogger('api.transcribe', requestId);

  try {
    const formData = await request.formData();
    const file = formData.get('file') ?? formData.get('audio');

    if (!(file instanceof File)) {
      return Response.json(
        {
          error: 'Upload a .txt transcript or a supported audio file.',
        },
        { status: 400 },
      );
    }

    const uploadKind = getTranscriptUploadKind(file);
    logger.info('Received transcript upload request.', {
      bytes: file.size,
      fileName: file.name,
      mimeType: file.type || 'unknown',
      uploadKind,
    });

    if (uploadKind === 'text') {
      const transcript = normalizeUploadedTranscriptText(await file.text()).trim();

      if (!transcript) {
        return Response.json(
          {
            error: 'The selected .txt file is empty.',
          },
          { status: 400 },
        );
      }

      logger.info('Transcript upload completed without LLM transcription.', {
        transcriptChars: transcript.length,
      });
      return Response.json(
        transcriptUploadResponseSchema.parse({
          transcript,
          provider: 'upload',
          degradedModes: [],
        }),
      );
    }

    if (uploadKind !== 'audio') {
      return Response.json(
        {
          error: 'Unsupported file type. Use .txt, MP3, WAV, M4A, or AAC.',
        },
        { status: 400 },
      );
    }

    if (!hasConfiguredTranscriptionModel()) {
      return Response.json(
        {
          error:
            'GOOGLE_GENERATIVE_AI_API_KEY is required for audio transcription. Plain .txt uploads work without it.',
        },
        { status: 503 },
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const startedAt = performance.now();
    logger.info('Starting audio transcription request to Gemini.', {
      bytes: bytes.byteLength,
      mediaType: getAudioTranscriptMediaType(file) ?? 'audio/mpeg',
      model: getTranscriptionModelId(),
    });
    const { text } = await generateText({
      model: getTranscriptionModel(),
      temperature: 0,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text:
                'Transcribe this deposition audio as faithfully as possible. Preserve speaker labels when you can. Return plain text only with no commentary.',
            },
            {
              type: 'file',
              data: bytes,
              mediaType: getAudioTranscriptMediaType(file) ?? 'audio/mpeg',
              filename: file.name,
            },
          ],
        },
      ],
    });

    logger.info('Audio transcription completed.', {
      durationMs: Math.round(performance.now() - startedAt),
      transcriptChars: text.length,
    });

    return Response.json(
      transcriptUploadResponseSchema.parse({
        transcript: normalizeUploadedTranscriptText(text).trim(),
        provider: 'gemini',
        degradedModes: [],
      }),
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Transcription failed unexpectedly.';
    logger.error('Transcript upload request failed.', errorMetadata(error));

    return Response.json(
      {
        error: message,
      },
      { status: 500 },
    );
  }
}
