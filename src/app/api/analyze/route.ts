import { ZodError } from 'zod';

import { analyzeRequestSchema } from '@/lib/schemas';
import { analyzeTranscripts } from '@/lib/pipeline/analyze';
import { createServerLogger, errorMetadata } from '@/lib/server/logger';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const requestId = crypto.randomUUID().slice(0, 8);
  const logger = createServerLogger('api.analyze', requestId);

  try {
    const payload = analyzeRequestSchema.parse(await request.json());
    logger.info('Received analysis request.', {
      transcriptAChars: payload.transcriptA.length,
      transcriptBChars: payload.transcriptB.length,
    });

    const startedAt = performance.now();
    const response = await analyzeTranscripts(payload, {
      onLog(event) {
        logger[event.level](`[${event.stage}] ${event.message}`);
      },
      onStage(event) {
        logger.info(`[${event.stage}] ${event.status}`, {
          durationMs: event.durationMs ?? null,
          message: event.message,
        });
      },
    });

    logger.info('Analysis request completed.', {
      contradictions: response.contradictions.length,
      durationMs: Math.round(performance.now() - startedAt),
      totalMs: response.meta.timingsMs.total,
    });

    return Response.json(response);
  } catch (error) {
    if (error instanceof ZodError) {
      logger.warn('Rejected invalid analysis request.', {
        details: error.flatten(),
      });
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
    logger.error('Analysis request failed.', errorMetadata(error));

    return Response.json(
      {
        error: message,
      },
      { status: 500 },
    );
  }
}
