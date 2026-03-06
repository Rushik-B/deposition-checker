import { generateText, Output } from 'ai';
import { z } from 'zod';

import { getModel } from '@/lib/llm/model';

type StructuredGenerationOptions<TSchema extends z.ZodTypeAny> = {
  schema: TSchema;
  system: string;
  prompt: string;
  name: string;
  description?: string;
  temperature?: number;
};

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
  const runAttempt = async (candidatePrompt: string) => {
    const result = await generateText({
      model: getModel(),
      system,
      prompt: candidatePrompt,
      temperature,
      output: Output.object({
        schema,
        name,
        description,
      }),
    });

    return result.output as z.infer<TSchema>;
  };

  try {
    return { output: await runAttempt(prompt), repaired: false };
  } catch (error) {
    const repairPrompt = `${prompt}

Your previous response could not be validated. Return only data that satisfies the requested structure. Do not add markdown, commentary, or extra keys.`;

    return { output: await runAttempt(repairPrompt), repaired: true };
  }
}
