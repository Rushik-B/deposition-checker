import { ZodError } from 'zod';

import { analyzeRequestSchema } from '@/lib/schemas';
import { analyzeTranscripts } from '@/lib/pipeline/analyze';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const payload = analyzeRequestSchema.parse(await request.json());
    const response = await analyzeTranscripts(payload);
    return Response.json(response);
  } catch (error) {
    if (error instanceof ZodError) {
      return Response.json(
        {
          error: 'Invalid request payload.',
          details: error.flatten(),
        },
        { status: 400 },
      );
    }

    const message =
      error instanceof Error ? error.message : 'Unexpected analysis failure.';

    return Response.json(
      {
        error: message,
      },
      { status: 500 },
    );
  }
}
