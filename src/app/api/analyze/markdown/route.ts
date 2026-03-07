import { ZodError } from 'zod';

import {
  createAnalysisMarkdownFilename,
  formatAnalysisMarkdown,
} from '@/lib/analysis-markdown';
import { analysisMarkdownExportRequestSchema } from '@/lib/schemas';

export const runtime = 'nodejs';

function buildContentDisposition(filename: string): string {
  const asciiFilename = filename.replace(/[^\x20-\x7E]/g, '');

  return `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function POST(request: Request) {
  try {
    const payload = analysisMarkdownExportRequestSchema.parse(await request.json());
    const generatedAt = new Date();
    const markdown = formatAnalysisMarkdown(payload.results, { generatedAt });
    const filename = createAnalysisMarkdownFilename(payload.results, generatedAt);

    return new Response(markdown, {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Disposition': buildContentDisposition(filename),
        'Content-Type': 'text/markdown; charset=utf-8',
      },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return Response.json(
        {
          error: 'Invalid markdown export payload.',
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
            : 'Unexpected markdown export failure.',
      },
      { status: 500 },
    );
  }
}
