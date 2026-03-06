import { generateText } from 'ai';

import {
  getTranscriptionModel,
  hasConfiguredTranscriptionModel,
} from '@/lib/llm/model';
import { transcriptionResponseSchema } from '@/lib/schemas';

export const runtime = 'nodejs';

const ACCEPTED_AUDIO_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
]);

export async function POST(request: Request) {
  if (!hasConfiguredTranscriptionModel()) {
    return Response.json(
      {
        error: 'GOOGLE_GENERATIVE_AI_API_KEY is required for audio transcription.',
      },
      { status: 503 },
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('audio');

    if (!(file instanceof File)) {
      return Response.json({ error: 'Upload an audio file.' }, { status: 400 });
    }

    if (file.type && !ACCEPTED_AUDIO_TYPES.has(file.type)) {
      return Response.json(
        {
          error: `Unsupported file type: ${file.type}`,
        },
        { status: 400 },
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
              mediaType: file.type || 'audio/mpeg',
              filename: file.name,
            },
          ],
        },
      ],
    });

    return Response.json(
      transcriptionResponseSchema.parse({
        transcript: text.trim(),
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
