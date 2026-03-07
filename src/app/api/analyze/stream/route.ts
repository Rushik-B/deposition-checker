import { ZodError } from 'zod';

import { analyzeTranscripts } from '@/lib/pipeline/analyze';
import type { AnalyzeStreamEvent } from '@/lib/pipeline/progress';
import { createServerLogger, errorMetadata } from '@/lib/server/logger';
import { analyzeRequestSchema } from '@/lib/schemas';

export const runtime = 'nodejs';

function encodeEvent(event: AnalyzeStreamEvent): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(event)}\n`);
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID().slice(0, 8);
  const logger = createServerLogger('api.analyze.stream', requestId);

  try {
    const payload = analyzeRequestSchema.parse(await request.json());
    logger.info('Received streaming analysis request.', {
      transcriptAChars: payload.transcriptA.length,
      transcriptBChars: payload.transcriptB.length,
    });

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const startedAt = performance.now();
        const send = (event: AnalyzeStreamEvent) => {
          controller.enqueue(encodeEvent(event));
        };

        try {
          const response = await analyzeTranscripts(payload, {
            onLog(event) {
              logger[event.level](`[${event.stage}] ${event.message}`);
              send({
                type: 'log',
                entry: {
                  id: crypto.randomUUID(),
                  level: event.level,
                  message: event.message,
                  stage: event.stage,
                  timestamp: new Date().toISOString(),
                },
              });
            },
            onStage(event) {
              logger.info(`[${event.stage}] ${event.status}`, {
                durationMs: event.durationMs ?? null,
                message: event.message,
              });
              send({
                type: 'stage',
                durationMs: event.durationMs,
                message: event.message,
                stage: event.stage,
                status: event.status,
              });
            },
          });

          send({
            type: 'result',
            data: response,
          });
          logger.info('Streaming analysis request completed.', {
            contradictions: response.contradictions.length,
            durationMs: Math.round(performance.now() - startedAt),
            totalMs: response.meta.timingsMs.total,
          });
        } catch (error) {
          logger.error('Streaming analysis request failed.', errorMetadata(error));
          send({
            type: 'error',
            error:
              error instanceof Error
                ? error.message
                : 'Unexpected analysis failure.',
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Content-Type': 'application/x-ndjson; charset=utf-8',
      },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      logger.warn('Rejected invalid streaming analysis request.', {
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

    logger.error('Unexpected failure before starting stream.', errorMetadata(error));
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unexpected analysis failure.',
      },
      { status: 500 },
    );
  }
}
