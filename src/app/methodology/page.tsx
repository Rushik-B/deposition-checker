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
    'A full explanation of the current contradiction detection pipeline, including normalization, claim extraction, matching, classification, confidence scoring, and fallback behavior.',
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
    detail: 'Normalize, extract, match, classify, score.',
  },
  {
    label: 'Turn chunk window',
    value: '40',
    detail: 'Chunks overlap by 5 turns before extraction.',
  },
  {
    label: 'Token guard',
    value: '~12k',
    detail: 'Oversized extraction chunks are split again.',
  },
  {
    label: 'Candidate cap',
    value: '90',
    detail: 'Matcher keeps only highest-overlap pairs.',
  },
];

const PIPELINE_STEPS: PipelineStep[] = [
  {
    id: 'normalize',
    stage: '01',
    title: 'Normalize transcripts',
    icon: Workflow,
    summary:
      'Raw deposition text is converted into structured witness turns and metadata that downstream stages can compare deterministically.',
    details: [
      'The first non-empty line becomes the header, then regex extraction attempts to pull the witness name and deposition date.',
      'Question and answer lines are stitched into chronological Q/A turns while preserving turn index and source line ranges.',
      'If no usable turns are found, the system records degraded mode and falls back to one synthetic unstructured turn.',
    ],
    outputs: ['header', 'witnessName', 'date', 'turns[]', 'degradedModes[]'],
  },
  {
    id: 'extract',
    stage: '02',
    title: 'Extract claims',
    icon: FileSearch,
    summary:
      'Each witness answer is distilled into atomic factual claims with reusable comparison signals attached.',
    details: [
      'Turns are chunked in sliding windows so structured extraction can run in bounded prompt sizes.',
      'With a configured analysis model, the app asks for structured claim objects and repairs malformed output when needed.',
      'Without a model, it falls back to heuristic sentence splitting plus rule-based polarity, topic, entity, time, hedge, self-correction, and specificity inference.',
    ],
    outputs: [
      'claimText',
      'topic',
      'entities[]',
      'timeRefs[]',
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
      'The matcher aggressively narrows the search space so only plausibly conflicting claims move forward.',
    details: [
      'Every A/B claim combination gets a deterministic prefilter based on topic overlap, entity overlap, temporal tension, or exact topic equality.',
      'Pairs are scored with a mixed topic score that combines topic name agreement, entity Jaccard overlap, and keyword Jaccard overlap.',
      'The matcher sorts by overlap, caps the list at 90 pairs, then either lets the model choose plausible contradictions or falls back to deterministic selection.',
    ],
    outputs: ['candidate pairs', 'matchReasons[]', 'overlapScore', 'degradedModes[]'],
  },
  {
    id: 'classify',
    stage: '04',
    title: 'Classify contradiction type',
    icon: ShieldAlert,
    summary:
      'Each candidate is labeled as direct, inferential, or likely false positive before surfacing decisions are made.',
    details: [
      'The preferred path is structured classification with reasoning, conflicting dimension, and a `shouldSurface` decision.',
      'If the model is unavailable or fails, heuristics handle known patterns such as scope narrowing, direct yes/no reversals, and temporal tension.',
      'Low-alignment pairs can be suppressed entirely so the score stage focuses on findings worth review.',
    ],
    outputs: ['type', 'reasoning', 'conflictingDimension', 'shouldSurface'],
  },
  {
    id: 'score',
    stage: '05',
    title: 'Score and rank contradictions',
    icon: Sigma,
    summary:
      'Surfaced contradictions receive a weighted confidence score and severity label, then are sorted strongest-first.',
    details: [
      'Base scores differ by contradiction type, then deterministic utility scores push confidence up or down.',
      'Topic overlap, specificity, and temporal conflict increase confidence; hedging, self-correction, and long date gaps decrease it.',
      'The raw score is clamped into the range 0.01 to 0.99, converted into severity buckets, and sorted descending.',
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
  'polarity',
  'specificity',
  'hedges',
  'selfCorrectionSignals',
  'keywords',
];

const MATCHING_FACTS = [
  'Prefilter threshold: keep a pair if topic overlap is at least 0.15, or if it shares entities, shows temporal tension, or has the same topic.',
  'Strong deterministic fallback: keep the pair if overlap is at least 0.32 or it has a strong reason such as shared topic or shared entities.',
  'Batch size for model-assisted matching: 30 candidate pairs per structured output call.',
  'Top reasons shown to the reviewer come from shared topic, entity overlap, temporal tension, and overall topic overlap.',
];

const CLASSIFICATION_TYPES = [
  {
    label: 'Direct',
    tone: 'A factual reversal, such as different yes/no answers or a clear statement that one deposition contradicts later.',
    examples: [
      'Claim polarity differs on the same topic with topic overlap of at least 0.30.',
      'Denying familiarity with Daniel Cho in one deposition and later admitting prior awareness.',
    ],
  },
  {
    label: 'Inferential',
    tone: 'The contradiction is not an explicit negation, but timing or context still creates real evidentiary tension.',
    examples: [
      'Temporal conflict of at least 0.45 plus topic overlap of at least 0.20.',
      'Useful for statements that imply different timelines without using opposite wording.',
    ],
  },
  {
    label: 'False Positive',
    tone: 'A mismatch that is likely noise, ambiguity, narrowed scope, or a self-corrected answer.',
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
    weight: '-0.16',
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
];

const RELIABILITY_NOTES = [
  'Missing witness or date metadata is logged as degraded mode during normalization.',
  'If transcript parsing fails, the normalizer creates one fallback turn so analysis can still continue.',
  'If extraction chunks exceed the token budget, the chunker splits them again and records token-guard degradation.',
  'If no analysis model is configured, extraction, matching, and classification all drop to deterministic or heuristic paths.',
  'Repair-pass flags indicate the model returned malformed structured output that required cleanup before use.',
  'If the matcher reaches the 90-pair cap, the run explicitly records that the candidate ceiling was hit.',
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
              <p className="text-lg font-medium leading-8 text-muted-foreground">
                This document traces the live analytical pipeline from transcript parsing through scoring. It outlines the exact thresholds, fallback paths, and formulas the detector utilizes in production.
              </p>
            </div>

            {/* Top Metrics Grid */}
            <dl className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 border-y border-border py-8">
              {TOP_METRICS.map((metric) => (
                <div key={metric.label} className="flex flex-col gap-1 pr-6 border-l-2 border-primary/20 pl-4 lg:border-l-0 lg:pl-0 lg:border-r lg:last:border-r-0 lg:border-border">
                  <dt className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{metric.label}</dt>
                  <dd className="text-2xl font-extrabold tracking-tight text-foreground">{metric.value}</dd>
                  <dd className="text-sm font-normal text-muted-foreground mt-1">{metric.detail}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Section 1: Pipeline */}
          <section id="pipeline" className="space-y-8 scroll-mt-20">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">1. End-to-end pipeline</h2>
              <p className="mt-2 font-medium text-muted-foreground leading-7">
                The workspace UI compresses progress into broader phases, but the backend engine sequentially executes these five distinct stages.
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
                        <div className="text-xs font-mono font-semibold uppercase tracking-wider text-muted-foreground mb-1">STAGE {step.stage}</div>
                        <h3 className="text-xl font-bold text-foreground">{step.title}</h3>
                        <p className="mt-2 font-medium text-muted-foreground leading-7">{step.summary}</p>
                      </div>
                      
                      <ul className="list-disc pl-5 space-y-2 text-sm font-medium text-muted-foreground marker:text-border">
                        {step.details.map((detail, i) => (
                          <li key={i} className="pl-1 leading-6">{detail}</li>
                        ))}
                      </ul>

                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mr-2">OUTPUTS:</span>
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
              <p className="mt-2 font-medium text-muted-foreground leading-7">
                Every extracted statement is normalized into a strict object schema. This enables downstream deterministic logic to compare signals without relying entirely on an LLM.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
              <div className="rounded-md border border-border bg-muted/30 overflow-hidden">
                <div className="flex items-center border-b border-border bg-muted/50 px-4 py-2">
                  <Braces className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-mono font-semibold text-muted-foreground">ClaimObject.ts</span>
                </div>
                <pre className="p-4 text-sm font-mono font-normal text-foreground overflow-x-auto leading-relaxed">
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
  polarity: 'positive' | 'negative';
  specificity: 'exact' | 'approx' | 'vague';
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
                    <span>Topic inference includes regex rules for whereabouts, sleep timelines, warehouse visits, and vehicle ownership.</span>
                  </li>
                  <li className="flex gap-3">
                    <BadgeInfo className="h-5 w-5 shrink-0 text-primary" />
                    <span>Specificity is graded automatically based on the presence of timing language and approximate qualifiers.</span>
                  </li>
                  <li className="flex gap-3">
                    <BadgeInfo className="h-5 w-5 shrink-0 text-primary" />
                    <span>Hedges and self-correction phrases are captured verbatim so scorers can apply calculated penalties.</span>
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
              <p className="mt-2 font-medium text-muted-foreground leading-7">
                Matching utilizes a hybrid of deterministic scoring and model selection. It aggressively narrows the search space to prevent comparing every weakly related claim.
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
                <div className="px-4 py-3 border-b border-border bg-muted/50 font-semibold text-sm text-foreground flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Topic Overlap Formula
                </div>
                <div className="p-4">
                  <pre className="text-xs font-mono font-normal text-foreground overflow-x-auto leading-loose">
{`topicOverlap = 
  (0.50 * topicMatch) + 
  (0.30 * entityJaccard) + 
  (0.20 * keywordJaccard)`}
                  </pre>
                  <p className="mt-4 text-xs font-normal text-muted-foreground leading-5">
                    *Entities and keywords use Jaccard similarity after standardizing lowercasing and stripping punctuation.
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
              <p className="mt-2 font-medium text-muted-foreground leading-7">
                Each candidate is labeled to determine what kind of contradiction the reviewer is observing. This stage provides the human-readable reasoning surfaced in the UI.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {CLASSIFICATION_TYPES.map((type) => (
                <div key={type.label} className="flex flex-col rounded-md border border-border p-5 bg-card">
                  <h3 className="text-lg font-bold text-foreground">{type.label}</h3>
                  <p className="mt-2 text-sm font-medium text-muted-foreground leading-relaxed flex-1">
                    {type.tone}
                  </p>
                  <div className="mt-4 pt-4 border-t border-border">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Examples</span>
                    <ul className="mt-3 space-y-2">
                      {type.examples.map((ex, i) => (
                        <li key={i} className="text-xs font-medium text-muted-foreground flex gap-2">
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
              <p className="mt-2 font-medium text-muted-foreground leading-7">
                The score establishes the rank and severity bucket. It relies exclusively on fixed programmatic weights, enabling complete transparency for every score surfaced.
              </p>
            </div>

            <div className="overflow-hidden rounded-md border border-border">
              <div className="bg-muted/50 px-4 py-3 border-b border-border flex items-center justify-between">
                <span className="font-mono text-sm font-semibold text-foreground">Score Calculation Formula</span>
                <span className="text-xs font-normal text-muted-foreground">confidence = clamp(rawScore, 0.01, 0.99)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-muted/20">
                      <th className="p-4 font-semibold text-muted-foreground whitespace-nowrap">Factor</th>
                      <th className="p-4 font-semibold text-muted-foreground whitespace-nowrap">Weight</th>
                      <th className="p-4 font-semibold text-muted-foreground min-w-[300px]">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {SCORE_FACTORS.map((factor) => (
                      <tr key={factor.label} className="hover:bg-muted/10 transition-colors">
                        <td className="p-4 font-semibold text-foreground whitespace-nowrap">
                          {factor.label}
                        </td>
                        <td className="p-4 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold font-mono ${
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
                <span className="text-sm font-mono text-rose-600 dark:text-rose-400">HIGH &ge; 0.78</span>
                <span className="text-muted-foreground">/</span>
                <span className="text-sm font-mono text-amber-600 dark:text-amber-400">MEDIUM &ge; 0.52</span>
                <span className="text-muted-foreground">/</span>
                <span className="text-sm font-mono text-blue-600 dark:text-blue-400">LOW &lt; 0.52</span>
              </div>
            </div>
          </section>

          <hr className="border-border" />

          {/* Section 6: Reliability */}
          <section id="reliability" className="space-y-6 scroll-mt-20">
            <div className="max-w-3xl">
              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">6. Fallbacks & safety</h2>
              <p className="mt-2 font-medium text-muted-foreground leading-7">
                The architecture is designed to degrade gracefully. Fallback logic guarantees processing continues even if structural parsers or external models fail.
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
              <h5 className="text-xs font-bold uppercase tracking-wider text-foreground mb-2 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                Transparency
              </h5>
              <p className="text-xs font-normal text-muted-foreground leading-relaxed">
                You can explain every surfaced confidence score directly from the code, even when an LLM participated earlier in the pipeline.
              </p>
            </div>
          </div>
        </aside>

      </div>
    </div>
  );
}