import type { LucideIcon } from 'lucide-react';
import {
  CircleAlert,
  FileSearch,
  GitCompareArrows,
  ListChecks,
  Scale,
  ShieldAlert,
  Workflow,
} from 'lucide-react';

import type { PipelineStageId } from '@/lib/pipeline/progress';
import type { ContradictionType } from '@/lib/schemas';

export type DepositionCheckerProps = {
  initialTranscriptA: string;
  initialTranscriptB: string;
};

export type TranscriptSlot = 'A' | 'B';

export type AnalysisStage = {
  id: PipelineStageId;
  title: string;
  description: string;
  icon: LucideIcon;
};

export type TypeAppearance = {
  label: string;
  description: string;
  icon: LucideIcon;
  badgeClassName: string;
  dotClassName: string;
  panelClassName: string;
  accentClassName: string;
};

export const ANALYSIS_STAGES: AnalysisStage[] = [
  {
    id: 'normalize',
    title: 'Normalize transcripts',
    description:
      'Split both depositions into comparable witness turns while preserving chronology.',
    icon: Workflow,
  },
  {
    id: 'extract',
    title: 'Extract claims',
    description:
      'Pull factual assertions, qualifiers, and timing language into comparable claims.',
    icon: FileSearch,
  },
  {
    id: 'match',
    title: 'Match candidates',
    description:
      'Prefilter both claim sets and keep only contradiction candidates worth deeper review.',
    icon: GitCompareArrows,
  },
  {
    id: 'classify',
    title: 'Classify contradictions',
    description:
      'Type each candidate as direct, inferential, or likely false positive.',
    icon: ListChecks,
  },
  {
    id: 'score',
    title: 'Score contradictions',
    description:
      'Apply deterministic confidence scoring, rank the findings, and surface the strongest contradictions.',
    icon: Scale,
  },
];

export const TYPE_APPEARANCE: Record<ContradictionType, TypeAppearance> = {
  DIRECT: {
    label: 'Direct',
    description: 'A plain factual conflict between the two depositions.',
    icon: ShieldAlert,
    badgeClassName:
      'border-signal-direct/15 bg-signal-direct-soft text-signal-direct',
    dotClassName: 'bg-signal-direct',
    panelClassName:
      'bg-signal-direct-soft text-signal-direct ring-1 ring-inset ring-signal-direct/15',
    accentClassName: 'bg-signal-direct',
  },
  INFERENTIAL: {
    label: 'Inferential',
    description: 'The conflict is implied through timing, framing, or context.',
    icon: Scale,
    badgeClassName:
      'border-signal-inferential/15 bg-signal-inferential-soft text-signal-inferential',
    dotClassName: 'bg-signal-inferential',
    panelClassName:
      'bg-signal-inferential-soft text-signal-inferential ring-1 ring-inset ring-signal-inferential/15',
    accentClassName: 'bg-signal-inferential',
  },
  FALSE_POSITIVE: {
    label: 'False positive',
    description: 'A surfaced mismatch that is likely noise rather than a real conflict.',
    icon: CircleAlert,
    badgeClassName:
      'border-signal-false-positive/15 bg-signal-false-positive-soft text-signal-false-positive',
    dotClassName: 'bg-signal-false-positive',
    panelClassName:
      'bg-signal-false-positive-soft text-signal-false-positive ring-1 ring-inset ring-signal-false-positive/15',
    accentClassName: 'bg-signal-false-positive',
  },
};

export const TYPE_ENTRIES = Object.entries(TYPE_APPEARANCE) as Array<
  [ContradictionType, TypeAppearance]
>;

export function countWords(value: string): number {
  return value.trim() ? value.trim().split(/\s+/).length : 0;
}

export function formatContribution(value: number): string {
  const prefix = value >= 0 ? '+' : '';
  return `${prefix}${value.toFixed(2)}`;
}

export function formatTokenLabel(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function formatDateLabel(value: string | null): string {
  if (!value) {
    return 'Unknown';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}
