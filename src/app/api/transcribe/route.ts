import { generateText } from 'ai';

import {
  getTranscriptionModel,
  hasConfiguredTranscriptionModel,
} from '@/lib/llm/model';
import { transcriptUploadResponseSchema } from '@/lib/schemas';
import {
  getAudioTranscriptMediaType,
  getTranscriptUploadKind,
  normalizeUploadedTranscriptText,
} from '@/lib/transcript-upload';

export const runtime = 'nodejs';

export async function POST(request: Request) {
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

    return Response.json(
      {
        error: message,
      },
      { status: 500 },
    );
  }
}
