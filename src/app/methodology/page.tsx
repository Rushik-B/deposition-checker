import type { Metadata } from 'next';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  BadgeInfo,
  Braces,
  Clock3,
  FileSearch,
  Filter,
  Scale,
  ShieldAlert,
  Sigma,
  Sparkles,
  Workflow,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Methodology | Contradiction Detector',
  description:
    'A readable explanation of the current contradiction detection pipeline, including architecture rationale, date-aware matching, deterministic scoring, and graceful fallback behavior.',
};

// --- DATA CONSTANTS (Preserved from your original file) ---

type PipelineStep = {
  id: string;
  stage: string;
  title: string;
  icon: LucideIcon;
  summary: string;
  details: string[];
  outputs: string[];
};

type ScoreFactor = {
  label: string;
  weight: string;
  direction: 'Boosts confidence' | 'Reduces confidence';
  note: string;
};

const TOP_METRICS = [
  {
    label: 'Pipeline stages',
    value: '5',
    detail: 'Normalize, extract, match, classify, then score.',
  },
  {
    label: 'Chunk window',
    value: '40 / 5',
    detail: '40-turn windows with 5-turn overlap for extraction.',
  },
  {
    label: 'Token guard',
    value: '~12k',
    detail: 'Oversized extraction chunks are recursively split.',
  },
  {
    label: 'Candidate cap',
    value: '90',
    detail: 'Only the highest-signal candidate pairs move forward.',
  },
];

const PIPELINE_STEPS: PipelineStep[] = [
  {
    id: 'normalize',
    stage: '01',
    title: 'Normalize transcripts',
    icon: Workflow,
    summary:
      'Raw deposition text is converted into structured turns and metadata so every later stage can compare testimony in a stable, auditable format.',
    details: [
      'The normalizer reads the preamble before the first Q/A pair, uses it to recover the document header, and attempts to extract the witness name and deposition date.',
      'Multi-line questions and answers are stitched back together into chronological turns with preserved turn indices and source line ranges.',
      'If parsing fails, the system records degraded mode and falls back to one synthetic unstructured turn so the run still completes instead of dying early.',
    ],
    outputs: ['header', 'witnessName', 'date', 'turns[]', 'degradedModes[]'],
  },
  {
    id: 'extract',
    stage: '02',
    title: 'Extract claims',
    icon: FileSearch,
    summary:
      'Each answer is split into atomic factual claims so downstream matching compares smaller units of testimony instead of entire paragraphs.',
    details: [
      'Turns are chunked into 40-turn sliding windows with 5-turn overlap, then guarded against a roughly 12k-token budget by splitting oversized chunks again.',
      'When an analysis model is configured, the app requests strict structured claim objects and can repair malformed output before continuing.',
      'If no model is available, or a chunk fails, the extractor falls back to sentence-level heuristics and infers topic, entities, time refs, date refs, polarity, specificity, hedges, and self-correction signals.',
    ],
    outputs: [
      'claimText',
      'topic',
      'entities[]',
      'timeRefs[]',
      'dateRefs[]',
      'polarity',
      'specificity',
      'hedges[]',
      'selfCorrectionSignals[]',
      'keywords[]',
    ],
  },
  {
    id: 'match',
    stage: '03',
    title: 'Match candidate pairs',
    icon: Filter,
    summary:
      'The matcher aggressively narrows the search space so classification only sees pairs that have a real chance of being about the same event.',
    details: [
      'Every A/B claim combination goes through a deterministic prefilter that considers topic overlap, entity overlap, temporal tension, shared dates, polarity opposition, and exact topic equality.',
      'Conflicting calendar dates act as an anti-signal: if both claims point to different dates and there is no stronger tie, the pair is dropped as probably describing different events.',
      'Remaining pairs are ranked, capped at 90, then either sent to the model in batches of 30 for final selection or reduced through deterministic strong-match rules.',
    ],
    outputs: ['candidate pairs', 'matchReasons[]', 'overlapScore', 'degradedModes[]'],
  },
  {
    id: 'classify',
    stage: '04',
    title: 'Classify contradiction type',
    icon: ShieldAlert,
    summary:
      'Each candidate is labeled as direct, inferential, or likely false positive so the UI can show both the contradiction type and the reasoning behind it.',
    details: [
      'The preferred path is structured classification that returns contradiction type, short reasoning, conflicting dimension, and a `shouldSurface` decision.',
      'If the model is unavailable or fails, heuristics still catch useful patterns such as scope narrowing, direct yes/no reversals, known acquaintance conflicts, and timeline tension.',
      'Weakly aligned pairs can be suppressed here so the scoring stage spends time only on findings that are actually worth a reviewer seeing.',
    ],
    outputs: ['type', 'reasoning', 'conflictingDimension', 'shouldSurface'],
  },
  {
    id: 'score',
    stage: '05',
    title: 'Score and rank contradictions',
    icon: Sigma,
    summary:
      'Surfaced contradictions receive a deterministic confidence score, severity tier, and final ranking so the strongest findings rise to the top first.',
    details: [
      'Base scores differ by contradiction type, then fixed weighted signals push confidence up or down in a fully explainable way.',
      'Topic alignment, specificity, and temporal conflict increase confidence; hedging, self-correction, deposition gap, and asymmetric specificity reduce it.',
      'The raw score is clamped into the range 0.01 to 0.99, labeled by severity, sorted descending, and event-level duplicates are collapsed to the highest-confidence finding.',
    ],
    outputs: ['confidence', 'severity', 'scoreBreakdown', 'ranked contradictions[]'],
  },
];

const CLAIM_FIELDS = [
  'id',
  'depositionId',
  'turnIndex',
  'question',
  'answerExcerpt',
  'claimText',
  'topic',
  'entities',
  'timeRefs',
  'dateRefs',
  'polarity',
  'specificity',
  'hedges',
  'selfCorrectionSignals',
  'keywords',
];

const MATCHING_FACTS = [
  'Prefilter threshold: keep a pair if topic overlap is at least 0.15, or if it shares entities, dates, temporal tension, polarity opposition, or the same topic.',
  'Date anti-signal: if both claims point to different calendar dates and there is no stronger tie, the pair is dropped before classification.',
  'Strong deterministic fallback: keep the pair if overlap is at least 0.32 or it has a strong reason such as shared topic, shared entities, shared date refs, or polarity opposition.',
  'Batch size for model-assisted matching: 30 candidate pairs per structured output call.',
  'Top reasons shown to the reviewer come from shared topic, entity overlap, shared date refs, polarity opposition, temporal tension, and overall topic overlap.',
];

const CLASSIFICATION_TYPES = [
  {
    label: 'Direct',
    tone: 'A factual reversal, such as incompatible yes/no answers or two statements that cannot both be true about the same event.',
    examples: [
      'Claim polarity differs on the same topic with topic overlap of at least 0.30.',
      'Denying familiarity with Daniel Cho in one deposition and later admitting prior awareness.',
    ],
  },
  {
    label: 'Inferential',
    tone: 'The contradiction is not a literal negation, but timing or context still creates meaningful evidentiary tension.',
    examples: [
      'Temporal conflict of at least 0.45 plus topic overlap of at least 0.20.',
      'Useful for statements that imply different timelines without using opposite wording.',
    ],
  },
  {
    label: 'False Positive',
    tone: 'A mismatch that is likely noise, ambiguity, narrowed scope, or a self-corrected answer rather than a contradiction worth heavy weight.',
    examples: [
      'Scope-narrowing example: a warehouse denial versus later testimony about the surrounding area.',
      'Low topic alignment can be suppressed outright when overlap drops below 0.20.',
    ],
  },
];

const SCORE_FACTORS: ScoreFactor[] = [
  {
    label: 'Base type score',
    weight: 'Direct: 0.58 | Inferential: 0.42 | False Pos: 0.10',
    direction: 'Boosts confidence',
    note: 'Contradiction type establishes the starting point before utility adjustments.',
  },
  {
    label: 'Topic alignment',
    weight: '+0.18',
    direction: 'Boosts confidence',
    note: 'Combines topic name agreement, entity overlap, and keyword overlap.',
  },
  {
    label: 'Specificity',
    weight: '+0.14',
    direction: 'Boosts confidence',
    note: 'More exact claims are stronger than vague ones. Lower-specificity claim limits the pair.',
  },
  {
    label: 'Temporal conflict',
    weight: '+0.10',
    direction: 'Boosts confidence',
    note: 'Bigger time differences create stronger tension when both claims include usable time references.',
  },
  {
    label: 'Hedge penalty',
    weight: '-0.25',
    direction: 'Reduces confidence',
    note: 'Language like “I do not remember,” “maybe,” or “around” weakens certainty.',
  },
  {
    label: 'Self-correction penalty',
    weight: '-0.10',
    direction: 'Reduces confidence',
    note: 'Explicit attempts to reconcile or soften testimony reduce contradiction confidence.',
  },
  {
    label: 'Deposition gap penalty',
    weight: '-0.06',
    direction: 'Reduces confidence',
    note: 'The penalty scales with the days between depositions, capped at one year.',
  },
  {
    label: 'Asymmetric specificity penalty',
    weight: '-0.12',
    direction: 'Reduces confidence',
    note: 'Exact-versus-approximate pairings are downweighted because they can reflect ordinary memory variance rather than a real contradiction.',
  },
];

const RELIABILITY_NOTES = [
  'Missing witness or date metadata is logged as degraded mode during normalization.',
  'If transcript parsing fails, the normalizer creates one fallback turn so analysis can still continue.',
  'If extraction chunks exceed the token budget, the chunker splits them again and records token-guard degradation.',
  'If no analysis model is configured, extraction, matching, and classification all drop to deterministic or heuristic paths.',
  'Repair-pass flags indicate the model returned malformed structured output that required cleanup before use.',
  'If the matcher reaches the 90-pair cap, the run explicitly records that the candidate ceiling was hit.',
  'After scoring, event-level deduplication keeps the highest-confidence finding when multiple contradictions describe the same underlying event.',
];

const PAGE_LINKS = [
  { href: '#pipeline', label: '1. Pipeline flow' },
  { href: '#claim-shape', label: '2. Structured output' },
  { href: '#matching', label: '3. Matching mechanics' },
  { href: '#classification', label: '4. Classification' },
  { href: '#scoring', label: '5. Confidence math' },
  { href: '#reliability', label: '6. Fallbacks & safety' },
];

export default function MethodologyDocs() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Navigation / Header context */}
      <header className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4 text-sm font-medium">
            <span className="text-muted-foreground">Documentation</span>
            <span className="text-muted-foreground">/</span>
            <span>Methodology</span>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Open Analyzer
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl items-start gap-12 px-4 py-10 sm:px-6 lg:px-8">
        {/* Main Content Area */}
        <main className="min-w-0 flex-1 space-y-24 pb-24 text-base leading-relaxed">
          
          {/* Hero Section */}
          <section className="space-y-8">
            <div className="space-y-4 max-w-3xl">
              <h1 className="text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">
                Contradiction Detection Methodology
              </h1>
              <p className="text-lg font-medium leading-8 text-muted-foreground sm:text-xl">
                This page explains the live pipeline the app runs today, from transcript normalization through contradiction ranking. It is designed to make the architectural choices easy to explain: why claims are extracted before comparison, why matching is date-aware, and why final confidence stays deterministic even when an LLM participates upstream.
              </p>
            </div>

            {/* Top Metrics Grid */}
            <dl className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 border-y border-border py-8">
              {TOP_METRICS.map((metric) => (
                <div key={metric.label} className="flex flex-col gap-1 pr-6 border-l-2 border-primary/20 pl-4 lg:border-l-0 lg:pl-0 lg:border-r lg:last:border-r-0 lg:border-border">
                  <dt className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{metric.label}</dt>
                  <dd className="text-2xl font-extrabold tracking-tight text-foreground">{metric.value}</dd>
                  <dd className="mt-1 text-sm font-medium leading-6 text-muted-foreground">{metric.detail}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Section 1: Pipeline */}
          <section id="pipeline" className="space-y-8 scroll-mt-20">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">1. End-to-end pipeline</h2>
              <p className="mt-3 text-base font-medium text-muted-foreground leading-7">
                The UI compresses analysis into a few progress states, but the backend deliberately separates the work into five stages so each phase can be debugged, explained, and degraded independently.
              </p>
            </div>

            <div className="relative border-l border-border ml-4 space-y-12">
              {PIPELINE_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div key={step.id} className="relative pl-8">
                    <span className="absolute -left-4 flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background">
                      <Icon className="h-4 w-4 text-primary" />
                    </span>
                    <div className="flex flex-col gap-4">
                      <div>
                        <div className="mb-1 text-xs font-mono font-semibold uppercase tracking-wider text-muted-foreground">STAGE {step.stage}</div>
                        <h3 className="text-2xl font-extrabold text-foreground">{step.title}</h3>
                        <p className="mt-2 text-base font-medium text-muted-foreground leading-7">{step.summary}</p>
                      </div>
                      
                      <ul className="list-disc pl-5 space-y-2 text-sm font-medium text-muted-foreground marker:text-border">
                        {step.details.map((detail, i) => (
                          <li key={i} className="pl-1 leading-6">{detail}</li>
                        ))}
                      </ul>

                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <span className="mr-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">OUTPUTS:</span>
                        {step.outputs.map((output) => (
                          <span key={output} className="inline-flex items-center rounded bg-muted px-2 py-0.5 text-xs font-mono font-medium text-muted-foreground border border-border/50">
                            {output}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <hr className="border-border" />

          {/* Section 2: Structured Output */}
          <section id="claim-shape" className="space-y-8 scroll-mt-20">
            <div className="max-w-3xl">
              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">2. Standardized claim shape</h2>
              <p className="mt-3 text-base font-medium text-muted-foreground leading-7">
                Every extracted statement is normalized into a strict schema. That structure is what lets the rest of the pipeline stay deterministic, inspectable, and resistant to prompt drift.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
              <div className="rounded-md border border-border bg-muted/30 overflow-hidden">
                <div className="flex items-center border-b border-border bg-muted/50 px-4 py-2">
                  <Braces className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-mono font-semibold text-muted-foreground">ClaimObject.ts</span>
                </div>
                <pre className="overflow-x-auto p-4 text-sm font-mono font-normal leading-relaxed text-foreground">
{`{
  id: string;
  depositionId: string;
  turnIndex: number;
  question: string;
  answerExcerpt: string;
  claimText: string;
  topic: string;
  entities: string[];
  timeRefs: string[];
  dateRefs: string[];
  polarity: 'affirm' | 'deny' | 'uncertain';
  specificity: 'exact' | 'approximate' | 'vague';
  hedges: string[];
  selfCorrectionSignals: string[];
  keywords: string[];
}`}
                </pre>
              </div>

              <div className="space-y-6">
                <h3 className="text-lg font-bold text-foreground">Heuristic Enrichments</h3>
                <p className="text-sm font-medium text-muted-foreground leading-6">
                  The fallback extractor enriches claims with deterministic rules when the model is unreachable:
                </p>
                <ul className="space-y-3 text-sm font-medium text-muted-foreground leading-6">
                  <li className="flex gap-3">
                    <BadgeInfo className="h-5 w-5 shrink-0 text-primary" />
                    <span>Topic inference includes regex rules for whereabouts, sleep timelines, warehouse visits, Daniel Cho acquaintance, and vehicle ownership.</span>
                  </li>
                  <li className="flex gap-3">
                    <BadgeInfo className="h-5 w-5 shrink-0 text-primary" />
                    <span>Date references are extracted directly and can be inherited from the previous short-answer turn when context clearly carries over.</span>
                  </li>
                  <li className="flex gap-3">
                    <BadgeInfo className="h-5 w-5 shrink-0 text-primary" />
                    <span>Specificity, hedges, and self-correction signals are captured explicitly so the scorer can apply transparent penalties instead of hidden judgment.</span>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          <hr className="border-border" />

          {/* Section 3: Matching */}
          <section id="matching" className="space-y-8 scroll-mt-20">
            <div className="max-w-3xl">
              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">3. Matching mechanics</h2>
              <p className="mt-3 text-base font-medium text-muted-foreground leading-7">
                Matching uses deterministic prefiltering first and model assistance second. The reason for that order is simple: the expensive, subjective step should only look at pairs that already share strong factual signals.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-8">
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-foreground">Pipeline Rules</h3>
                <ul className="list-disc pl-5 space-y-2 text-sm font-medium text-muted-foreground marker:text-border">
                  {MATCHING_FACTS.map((fact, i) => (
                    <li key={i} className="pl-1 leading-6">{fact}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-md border border-border bg-muted/30">
                <div className="flex items-center gap-2 border-b border-border bg-muted/50 px-4 py-3 text-sm font-semibold text-foreground">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Topic Overlap Formula
                </div>
                <div className="p-4">
                  <pre className="overflow-x-auto text-xs font-mono font-normal leading-loose text-foreground">
{`topicOverlap = 
  (0.50 * topicMatch) + 
  (0.30 * entityJaccard) + 
  (0.20 * keywordJaccard)`}
                  </pre>
                  <p className="mt-4 text-xs font-normal text-muted-foreground leading-5">
                    Entities and keywords use Jaccard similarity after lowercasing and punctuation stripping, then the matcher layers date and polarity boosts on top for ranking.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <hr className="border-border" />

          {/* Section 4: Classification */}
          <section id="classification" className="space-y-8 scroll-mt-20">
            <div className="max-w-3xl">
              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">4. Classification typings</h2>
              <p className="mt-3 text-base font-medium text-muted-foreground leading-7">
                Classification is where the pipeline turns structured pair data into reviewer-facing reasoning. This is the stage that answers not just "are these related?" but "why is this worth surfacing?"
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {CLASSIFICATION_TYPES.map((type) => (
                <div key={type.label} className="flex flex-col rounded-md border border-border p-5 bg-card">
                  <h3 className="text-lg font-bold text-foreground">{type.label}</h3>
                  <p className="mt-2 flex-1 text-sm font-medium text-muted-foreground leading-6">
                    {type.tone}
                  </p>
                  <div className="mt-4 pt-4 border-t border-border">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Examples</span>
                    <ul className="mt-3 space-y-2">
                      {type.examples.map((ex, i) => (
                        <li key={i} className="flex gap-2 text-xs font-medium text-muted-foreground">
                          <span className="text-primary mt-0.5">•</span>
                          <span className="leading-relaxed">{ex}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <hr className="border-border" />

          {/* Section 5: Confidence Scoring */}
          <section id="scoring" className="space-y-8 scroll-mt-20">
            <div className="max-w-3xl">
              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">5. Confidence scoring & severity</h2>
              <p className="mt-3 text-base font-medium text-muted-foreground leading-7">
                The final score is intentionally deterministic. That architectural choice matters because it keeps the highest-stakes output, the ranked contradictions shown to a reviewer, explainable directly from code and not from model vibes.
              </p>
            </div>

            <div className="overflow-hidden rounded-md border border-border">
              <div className="bg-muted/50 px-4 py-3 border-b border-border flex items-center justify-between">
                <span className="font-mono text-sm font-semibold text-foreground">Score Calculation Formula</span>
                <span className="text-xs font-normal text-muted-foreground">confidence = clamp(rawScore, 0.01, 0.99)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/20">
                      <th className="p-4 font-semibold text-muted-foreground whitespace-nowrap">Factor</th>
                      <th className="p-4 font-semibold text-muted-foreground whitespace-nowrap">Weight</th>
                      <th className="min-w-[300px] p-4 font-semibold text-muted-foreground">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {SCORE_FACTORS.map((factor) => (
                      <tr key={factor.label} className="hover:bg-muted/10 transition-colors">
                        <td className="p-4 font-semibold text-foreground whitespace-nowrap">
                          {factor.label}
                        </td>
                        <td className="p-4 whitespace-nowrap">
                          <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold font-mono ${
                            factor.direction === 'Boosts confidence' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 
                            factor.direction === 'Reduces confidence' ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400' :
                            'bg-muted text-muted-foreground'
                          }`}>
                            {factor.weight}
                          </span>
                        </td>
                        <td className="p-4 font-medium text-muted-foreground leading-relaxed">
                          {factor.note}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 mt-4">
              <div className="flex items-center gap-3 border border-border rounded px-4 py-2 bg-muted/20">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Severity Tiers:</span>
                <span className="text-sm font-mono font-medium text-rose-600 dark:text-rose-400">HIGH &ge; 0.78</span>
                <span className="text-muted-foreground">/</span>
                <span className="text-sm font-mono font-medium text-amber-600 dark:text-amber-400">MEDIUM &ge; 0.52</span>
                <span className="text-muted-foreground">/</span>
                <span className="text-sm font-mono font-medium text-blue-600 dark:text-blue-400">LOW &lt; 0.52</span>
              </div>
            </div>
          </section>

          <hr className="border-border" />

          {/* Section 6: Reliability */}
          <section id="reliability" className="space-y-6 scroll-mt-20">
            <div className="max-w-3xl">
              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">6. Fallbacks & safety</h2>
              <p className="mt-3 text-base font-medium text-muted-foreground leading-7">
                The architecture is designed to degrade gracefully. That is intentional: an analysis tool for messy transcripts is more useful when it returns a transparent lower-confidence result than when it crashes on imperfect input.
              </p>
            </div>

            <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {RELIABILITY_NOTES.map((note, i) => (
                <li key={i} className="flex gap-3 rounded-md border border-border p-4 bg-card">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500/70 mt-0.5" />
                  <span className="text-sm font-medium text-muted-foreground leading-relaxed">{note}</span>
                </li>
              ))}
            </ul>
          </section>
        </main>

        {/* Sticky Right Sidebar (Table of Contents) */}
        <aside className="sticky top-24 hidden w-64 shrink-0 lg:block">
          <div className="space-y-4">
            <h4 className="text-sm font-bold tracking-tight text-foreground">On this page</h4>
            <nav className="flex flex-col space-y-3 border-l-2 border-border/50">
              {PAGE_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="pl-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground hover:border-foreground border-l-2 -ml-[2px] border-transparent"
                >
                  {link.label}
                </a>
              ))}
            </nav>
            
            <div className="mt-8 rounded-md bg-muted/30 p-4 border border-border">
              <h5 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                Transparency
              </h5>
              <p className="text-xs font-normal text-muted-foreground leading-relaxed">
                You can explain every surfaced confidence score directly from code, even when an LLM participated earlier in extraction, matching, or classification.
              </p>
            </div>
          </div>
        </aside>

      </div>
    </div>
  );
}
