import { ZodError } from 'zod';

import { analyzeTranscripts } from '@/lib/pipeline/analyze';
import type { AnalyzeStreamEvent } from '@/lib/pipeline/progress';
import { analyzeRequestSchema } from '@/lib/schemas';

export const runtime = 'nodejs';

function encodeEvent(event: AnalyzeStreamEvent): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(event)}\n`);
}

export async function POST(request: Request) {
  try {
    const payload = analyzeRequestSchema.parse(await request.json());

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: AnalyzeStreamEvent) => {
          controller.enqueue(encodeEvent(event));
        };

        try {
          const response = await analyzeTranscripts(payload, {
            onLog(event) {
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
        } catch (error) {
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
      return Response.json(
        {
          error: 'Invalid request payload.',
          details: error.flatten(),
        },
        { status: 400 },
      );
    }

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
