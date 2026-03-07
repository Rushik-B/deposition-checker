import { anthropic } from '@ai-sdk/anthropic';
import { google } from '@ai-sdk/google';

export type LlmProvider = 'gemini' | 'anthropic';

const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite-preview';
const DEFAULT_GEMINI_TRANSCRIPTION_MODEL = 'gemini-3.1-flash-preview';
const DEFAULT_ANTHROPIC_MODEL = 'claude-sonnet-4-5';

export function getProvider(): LlmProvider {
  return process.env.LLM_PROVIDER?.toLowerCase() === 'anthropic'
    ? 'anthropic'
    : 'gemini';
}

export function getAnalysisModelId(provider = getProvider()): string {
  return provider === 'anthropic'
    ? process.env.ANTHROPIC_MODEL ?? DEFAULT_ANTHROPIC_MODEL
    : process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL;
}

export function hasConfiguredAnalysisModel(provider = getProvider()): boolean {
  return provider === 'anthropic'
    ? Boolean(process.env.ANTHROPIC_API_KEY)
    : Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
}

export function hasConfiguredTranscriptionModel(): boolean {
  return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
}

export function getModel() {
  if (getProvider() === 'anthropic') {
    return anthropic(process.env.ANTHROPIC_MODEL ?? DEFAULT_ANTHROPIC_MODEL);
  }

  return google(process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL);
}

export function getTranscriptionModel() {
  return google(
    process.env.GEMINI_TRANSCRIPTION_MODEL ?? DEFAULT_GEMINI_TRANSCRIPTION_MODEL,
  );
}

export function getTranscriptionModelId(): string {
  return process.env.GEMINI_TRANSCRIPTION_MODEL ?? DEFAULT_GEMINI_TRANSCRIPTION_MODEL;
}
