import type { AnalyzeResponse } from '@/lib/schemas';

export const PIPELINE_STAGE_IDS = [
  'normalize',
  'extract',
  'match',
  'classify',
  'score',
] as const;

export type PipelineStageId = (typeof PIPELINE_STAGE_IDS)[number];
export type PipelineStageState = 'pending' | 'active' | 'completed' | 'failed';
export type PipelineLogLevel = 'debug' | 'info' | 'warn' | 'error';
export type PipelineLogger = (
  level: PipelineLogLevel,
  message: string,
) => Promise<void> | void;

export type PipelineStageProgress = Record<
  PipelineStageId,
  {
    state: PipelineStageState;
    durationMs: number | null;
    message: string | null;
  }
>;

export type PipelineLogEntry = {
  id: string;
  stage: PipelineStageId | 'system';
  level: PipelineLogLevel;
  message: string;
  timestamp: string;
};

export type PipelineStageEvent = {
  type: 'stage';
  stage: PipelineStageId;
  status: 'started' | 'completed' | 'failed';
  message: string;
  durationMs?: number;
};

export type PipelineLogEvent = {
  type: 'log';
  entry: PipelineLogEntry;
};

export type PipelineResultEvent = {
  type: 'result';
  data: AnalyzeResponse;
};

export type PipelineErrorEvent = {
  type: 'error';
  error: string;
};

export type AnalyzeStreamEvent =
  | PipelineStageEvent
  | PipelineLogEvent
  | PipelineResultEvent
  | PipelineErrorEvent;

export function createInitialStageProgress(): PipelineStageProgress {
  return {
    normalize: {
      state: 'pending',
      durationMs: null,
      message: null,
    },
    extract: {
      state: 'pending',
      durationMs: null,
      message: null,
    },
    match: {
      state: 'pending',
      durationMs: null,
      message: null,
    },
    classify: {
      state: 'pending',
      durationMs: null,
      message: null,
    },
    score: {
      state: 'pending',
      durationMs: null,
      message: null,
    },
  };
}
