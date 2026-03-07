import { z } from 'zod';

export const depositionIdSchema = z.enum(['A', 'B']);
export const polaritySchema = z.enum(['affirm', 'deny', 'uncertain']);
export const specificitySchema = z.enum(['exact', 'approximate', 'vague']);
export const contradictionTypeSchema = z.enum([
  'DIRECT',
  'INFERENTIAL',
  'FALSE_POSITIVE',
]);
export const severitySchema = z.enum(['HIGH', 'MEDIUM', 'LOW']);

export const normalizedTurnSchema = z.object({
  turnIndex: z.number().int().nonnegative(),
  question: z.string(),
  answer: z.string(),
  rawText: z.string(),
  lineStart: z.number().int().positive().nullable(),
  lineEnd: z.number().int().positive().nullable(),
});

export const normalizedTranscriptSchema = z.object({
  depositionId: depositionIdSchema,
  header: z.string().nullable(),
  witnessName: z.string().nullable(),
  date: z.string().nullable(),
  turns: z.array(normalizedTurnSchema),
  degradedModes: z.array(z.string()),
});

export const claimSchema = z.object({
  id: z.string(),
  depositionId: depositionIdSchema,
  turnIndex: z.number().int().nonnegative(),
  question: z.string(),
  answerExcerpt: z.string(),
  claimText: z.string(),
  topic: z.string(),
  entities: z.array(z.string()),
  timeRefs: z.array(z.string()),
  dateRefs: z.array(z.string()),
  polarity: polaritySchema,
  specificity: specificitySchema,
  hedges: z.array(z.string()),
  selfCorrectionSignals: z.array(z.string()),
  keywords: z.array(z.string()),
});

export const extractedClaimDraftSchema = claimSchema.omit({
  id: true,
  depositionId: true,
  question: true,
}).extend({
  // dateRefs is optional in LLM output — extractor always re-derives them
  // deterministically from the question + claim text as a safety net.
  dateRefs: z.array(z.string()).optional(),
});

export const extractionOutputSchema = z.object({
  claims: z.array(extractedClaimDraftSchema),
});

export const candidatePairSchema = z.object({
  claimAId: z.string(),
  claimBId: z.string(),
  matchReasons: z.array(z.string()).min(1),
  overlapScore: z.number().min(0).max(1),
});

export const matchOutputSchema = z.object({
  pairs: z.array(
    candidatePairSchema.pick({
      claimAId: true,
      claimBId: true,
      matchReasons: true,
    }),
  ),
});

export const classificationSchema = z.object({
  pairId: z.string(),
  type: contradictionTypeSchema,
  reasoning: z.string(),
  conflictingDimension: z.string(),
  shouldSurface: z.boolean(),
});

export const classificationOutputSchema = classificationSchema.omit({
  pairId: true,
});

export const scoreBreakdownSchema = z.object({
  base: z.number(),
  topicAlignment: z.object({
    signal: z.number(),
    contribution: z.number(),
  }),
  specificity: z.object({
    signal: z.number(),
    contribution: z.number(),
  }),
  temporalConflict: z.object({
    signal: z.number(),
    contribution: z.number(),
  }),
  hedgePenalty: z.object({
    signal: z.number(),
    contribution: z.number(),
  }),
  selfCorrectionPenalty: z.object({
    signal: z.number(),
    contribution: z.number(),
  }),
  depositionGapPenalty: z.object({
    signal: z.number(),
    contribution: z.number(),
  }),
  asymmetricSpecificityPenalty: z.object({
    signal: z.number(),
    contribution: z.number(),
  }),
  rawScore: z.number(),
  confidence: z.number(),
});

export const scoredContradictionSchema = z.object({
  id: z.string(),
  type: contradictionTypeSchema,
  severity: severitySchema,
  confidence: z.number().min(0.01).max(0.99),
  reasoning: z.string(),
  conflictingDimension: z.string(),
  matchReasons: z.array(z.string()),
  claimA: claimSchema,
  claimB: claimSchema,
  scoreBreakdown: scoreBreakdownSchema,
});

export const analyzeRequestSchema = z.object({
  transcriptA: z.string().trim().min(1, 'Transcript A is required.'),
  transcriptB: z.string().trim().min(1, 'Transcript B is required.'),
});

export const analysisMetaSchema = z.object({
  counts: z.object({
    transcriptATurns: z.number().int().nonnegative(),
    transcriptBTurns: z.number().int().nonnegative(),
    claimsA: z.number().int().nonnegative(),
    claimsB: z.number().int().nonnegative(),
    candidatePairs: z.number().int().nonnegative(),
    surfacedPairs: z.number().int().nonnegative(),
  }),
  timingsMs: z.object({
    normalize: z.number().int().nonnegative(),
    extract: z.number().int().nonnegative(),
    match: z.number().int().nonnegative(),
    classify: z.number().int().nonnegative(),
    score: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
  degradedModes: z.array(z.string()),
  provider: z.enum(['gemini', 'anthropic']),
  witnessName: z.string().nullable(),
  depositionDates: z.object({
    A: z.string().nullable(),
    B: z.string().nullable(),
  }),
});

export const analyzeResponseSchema = z.object({
  contradictions: z.array(scoredContradictionSchema),
  meta: analysisMetaSchema,
});

export const analysisMarkdownExportRequestSchema = z.object({
  results: analyzeResponseSchema,
});

export const transcriptUploadResponseSchema = z.object({
  transcript: z.string(),
  provider: z.enum(['gemini', 'upload']),
  degradedModes: z.array(z.string()),
});

export type DepositionId = z.infer<typeof depositionIdSchema>;
export type Polarity = z.infer<typeof polaritySchema>;
export type Specificity = z.infer<typeof specificitySchema>;
export type ContradictionType = z.infer<typeof contradictionTypeSchema>;
export type Severity = z.infer<typeof severitySchema>;
export type NormalizedTurn = z.infer<typeof normalizedTurnSchema>;
export type NormalizedTranscript = z.infer<typeof normalizedTranscriptSchema>;
export type Claim = z.infer<typeof claimSchema>;
export type ExtractedClaimDraft = z.infer<typeof extractedClaimDraftSchema>;
export type CandidatePair = z.infer<typeof candidatePairSchema>;
export type Classification = z.infer<typeof classificationSchema>;
export type ScoredContradiction = z.infer<typeof scoredContradictionSchema>;
export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;
export type AnalyzeResponse = z.infer<typeof analyzeResponseSchema>;
export type AnalysisMarkdownExportRequest = z.infer<
  typeof analysisMarkdownExportRequestSchema
>;
export type TranscriptUploadResponse = z.infer<typeof transcriptUploadResponseSchema>;
