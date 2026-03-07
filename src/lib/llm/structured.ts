import { generateText, Output } from 'ai';
import type { GoogleLanguageModelOptions } from '@ai-sdk/google';
import { z } from 'zod';

import { getAnalysisModelId, getModel, getProvider } from '@/lib/llm/model';
import { createServerLogger, errorMetadata } from '@/lib/server/logger';

type StructuredGenerationOptions<TSchema extends z.ZodTypeAny> = {
  schema: TSchema;
  system: string;
  prompt: string;
  name: string;
  description?: string;
  temperature?: number;
};

function getProviderOptions(provider: string, modelId: string) {
  if (provider === 'gemini' && modelId === 'gemini-3-flash-preview') {
    return {
      google: {
        thinkingConfig: {
          // The preview model can spend minutes on hidden reasoning even for tiny JSON tasks.
          thinkingBudget: 0,
        },
      } satisfies GoogleLanguageModelOptions,
    };
  }

  return undefined;
}

export async function generateStructuredOutput<TSchema extends z.ZodTypeAny>({
  schema,
  system,
  prompt,
  name,
  description,
  temperature = 0.1,
}: StructuredGenerationOptions<TSchema>): Promise<{
  output: z.infer<TSchema>;
  repaired: boolean;
}> {
  const logger = createServerLogger('llm.structured');
  const provider = getProvider();
  const modelId = getAnalysisModelId(provider);
  const providerOptions = getProviderOptions(provider, modelId);

  const runAttempt = async (
    candidatePrompt: string,
    attempt: 'primary' | 'repair',
  ) => {
    const startedAt = performance.now();
    logger.debug(`Starting ${attempt} structured LLM call.`, {
      description,
      model: modelId,
      operation: name,
      promptChars: candidatePrompt.length,
      provider,
      systemChars: system.length,
      temperature,
    });

    const result = await generateText({
      model: getModel(),
      system,
      prompt: candidatePrompt,
      temperature,
      providerOptions,
      output: Output.object({
        schema,
        name,
        description,
      }),
    });

    const durationMs = Math.round(performance.now() - startedAt);

    logger.info(`Structured LLM call succeeded.`, {
      durationMs,
      model: modelId,
      operation: name,
      provider,
      repaired: attempt === 'repair',
    });

    return result.output as z.infer<TSchema>;
  };

  try {
    return { output: await runAttempt(prompt, 'primary'), repaired: false };
  } catch (error) {
    logger.warn(`Primary structured LLM call failed. Retrying with repair prompt.`, {
      model: modelId,
      operation: name,
      provider,
      ...errorMetadata(error),
    });

    const repairPrompt = `${prompt}

Your previous response could not be validated. Return only data that satisfies the requested structure. Do not add markdown, commentary, or extra keys.`;

    try {
      return { output: await runAttempt(repairPrompt, 'repair'), repaired: true };
    } catch (repairError) {
      logger.error(`Repair structured LLM call failed.`, {
        model: modelId,
        operation: name,
        provider,
        ...errorMetadata(repairError),
      });
      throw repairError;
    }
  }
}
