'use client';

import { useState } from 'react';
import {
  ChevronDown,
  Download,
  FileSearch,
  LoaderCircle,
  Sparkles,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ANALYSIS_STAGES,
  formatContribution,
  formatTokenLabel,
  TYPE_APPEARANCE,
  type AnalysisStage,
} from '@/components/deposition-workspace/config';
import { MetricTile } from '@/components/deposition-workspace/metric-tile';
import type { AnalyzeResponse, ScoredContradiction } from '@/lib/schemas';
import { cn } from '@/lib/utils';

type ResultsPanelProps = {
  activeStage: AnalysisStage;
  isExportingMarkdown: boolean;
  isAnalyzing: boolean;
  onExportMarkdown: () => void;
  results: AnalyzeResponse | null;
};

export function ResultsPanel({
  activeStage,
  isExportingMarkdown,
  isAnalyzing,
  onExportMarkdown,
  results,
}: ResultsPanelProps) {
  const meta = results?.meta ?? null;

  return (
    <section className="flex min-w-0 flex-col gap-5" aria-busy={isAnalyzing}>
      <div className="flex flex-col gap-4 2xl:flex-row 2xl:items-start 2xl:justify-between">
        <div className="flex min-w-0 max-w-3xl flex-col gap-2">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Review Surface
          </p>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Surfaced contradictions
            {results ? (
              <span className="ml-3 text-2xl font-normal text-muted-foreground">
                ({results.contradictions.length})
              </span>
            ) : null}
          </h2>
          <p className="text-sm leading-7 text-muted-foreground sm:text-base">
            Every surfaced pair is typed, excerpted, and scored so you can review
            both claims side by side with full confidence breakdowns.
          </p>
        </div>

        {meta ? (
          <div className="flex flex-col gap-3 2xl:min-w-[32rem]">
            <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end">
              <p className="text-xs text-muted-foreground sm:mr-auto 2xl:max-w-[15rem] 2xl:text-right">
                Save a clean Markdown report for this completed analysis run.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={onExportMarkdown}
                disabled={isAnalyzing || isExportingMarkdown}
              >
                {isExportingMarkdown ? (
                  <LoaderCircle className="animate-spin" data-icon="inline-start" />
                ) : (
                  <Download data-icon="inline-start" />
                )}
                {isExportingMarkdown ? 'Preparing markdown' : 'Save markdown'}
              </Button>
            </div>

            <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 2xl:grid-cols-4">
              <MetricTile
                compact
                className="border-border/70 bg-card/80"
                label="Claims A"
                value={meta.counts.claimsA.toString()}
              />
              <MetricTile
                compact
                className="border-border/70 bg-card/80"
                label="Claims B"
                value={meta.counts.claimsB.toString()}
              />
              <MetricTile
                compact
                className="border-border/70 bg-card/80"
                label="Candidate pairs"
                value={meta.counts.candidatePairs.toString()}
              />
              <MetricTile
                compact
                className="border-border/70 bg-card/80"
                label="Surfaced"
                value={meta.counts.surfacedPairs.toString()}
              />
            </div>
          </div>
        ) : null}
      </div>

      {isAnalyzing ? (
        <div className="flex items-center gap-3 rounded-lg border border-primary/20 bg-primary/[0.03] px-5 py-4">
          <LoaderCircle className="size-5 shrink-0 animate-spin text-primary" />
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-medium text-foreground" aria-live="polite" role="status">
              {activeStage.title}
            </p>
            <p className="text-sm text-muted-foreground">
              {activeStage.description}
            </p>
          </div>
        </div>
      ) : null}

      {isAnalyzing ? (
        <LoadingResults />
      ) : results ? (
        results.contradictions.length ? (
          <div className="flex flex-col gap-5">
            {results.contradictions.map((contradiction) => (
              <ResultCard key={contradiction.id} contradiction={contradiction} />
            ))}
          </div>
        ) : (
          <Card className="border border-border/80 bg-card shadow-[0_10px_24px_rgba(63,46,29,0.05)]">
            <CardContent className="p-0">
              <Empty className="min-h-[18rem] rounded-none border-0">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Sparkles />
                  </EmptyMedia>
                  <EmptyTitle>No surfaced contradictions</EmptyTitle>
                  <EmptyDescription>
                    The current pair did not cross the surfacing threshold.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  Adjust the witness text or upload a new deposition before running again.
                </EmptyContent>
              </Empty>
            </CardContent>
          </Card>
        )
      ) : (
        <Empty className="min-h-[18rem] rounded-md border-border/80 bg-card shadow-[0_10px_24px_rgba(63,46,29,0.05)]">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileSearch />
            </EmptyMedia>
            <EmptyTitle>Evidence review is empty</EmptyTitle>
            <EmptyDescription>
              The workspace is ready. Analyze both depositions to surface contradictions.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            You will see typed findings, side-by-side excerpts, and a collapsible scoring
            breakdown for each contradiction.
          </EmptyContent>
        </Empty>
      )}
    </section>
  );
}

function ResultCard({ contradiction }: { contradiction: ScoredContradiction }) {
  const appearance = TYPE_APPEARANCE[contradiction.type];
  const ContradictionIcon = appearance.icon;
  const confidencePercent = Math.round(contradiction.confidence * 100);
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Card className="overflow-hidden border border-border/80 bg-card shadow-[0_10px_24px_rgba(63,46,29,0.05)]">
      <div className={cn('h-1.5 w-full', appearance.accentClassName)} />

      <CardHeader className="gap-5">
        <div className="flex flex-wrap gap-2">
          <Badge className={cn('border px-3 py-1', appearance.badgeClassName)}>
            {appearance.label}
          </Badge>
          <Badge variant="outline" className="px-3 py-1">
            {formatTokenLabel(contradiction.severity)} severity
          </Badge>
          <Badge variant="secondary" className="px-3 py-1">
            {formatTokenLabel(contradiction.conflictingDimension)}
          </Badge>
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_14rem]">
          <div className="flex min-w-0 items-start gap-4">
            <div
              className={cn(
                'flex size-11 shrink-0 items-center justify-center rounded-md',
                appearance.panelClassName,
              )}
            >
              <ContradictionIcon />
            </div>

            <div className="flex min-w-0 flex-col gap-2">
              <CardTitle className="text-lg leading-7 sm:text-xl">
                {contradiction.reasoning}
              </CardTitle>
              <CardDescription className="max-w-3xl leading-6">
                Conflict dimension: {formatTokenLabel(contradiction.conflictingDimension)}.
                Review both surfaced claims below, then expand the score breakdown if you
                need the confidence drivers.
              </CardDescription>
            </div>
          </div>

          <MetricTile
            label="Confidence"
            value={`${confidencePercent}%`}
            helper={`Base score ${contradiction.scoreBreakdown.base.toFixed(2)} before adjustments.`}
          />
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        <div className="grid gap-4 xl:grid-cols-2">
          <ClaimPanel
            answerExcerpt={contradiction.claimA.answerExcerpt}
            claimText={contradiction.claimA.claimText}
            depositionLabel="Deposition A"
            question={contradiction.claimA.question}
            turnIndex={contradiction.claimA.turnIndex}
          />
          <ClaimPanel
            answerExcerpt={contradiction.claimB.answerExcerpt}
            claimText={contradiction.claimB.claimText}
            depositionLabel="Deposition B"
            question={contradiction.claimB.question}
            turnIndex={contradiction.claimB.turnIndex}
          />
        </div>

        <Collapsible
          open={isOpen}
          onOpenChange={setIsOpen}
          className="rounded-md border border-border/80 bg-background"
        >
          <div className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Score breakdown
              </p>
              <p className="text-sm leading-6 text-muted-foreground">
                Positive values raise confidence. Penalties push the final score down.
              </p>
            </div>

            <CollapsibleTrigger
              render={<Button variant="secondary" size="sm" className="w-full md:w-auto" />}
            >
              {isOpen ? 'Hide' : 'Show'} breakdown
              <ChevronDown
                data-icon="inline-end"
                className={cn('transition-transform', isOpen && 'rotate-180')}
              />
            </CollapsibleTrigger>
          </div>

          <CollapsibleContent className="px-4 pb-4">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <MetricTile label="Base" value={contradiction.scoreBreakdown.base.toFixed(2)} />
              <MetricTile
                label="Topic alignment"
                value={formatContribution(
                  contradiction.scoreBreakdown.topicAlignment.contribution,
                )}
                helper={`Signal ${contradiction.scoreBreakdown.topicAlignment.signal.toFixed(2)}`}
              />
              <MetricTile
                label="Specificity"
                value={formatContribution(
                  contradiction.scoreBreakdown.specificity.contribution,
                )}
                helper={`Signal ${contradiction.scoreBreakdown.specificity.signal.toFixed(2)}`}
              />
              <MetricTile
                label="Temporal conflict"
                value={formatContribution(
                  contradiction.scoreBreakdown.temporalConflict.contribution,
                )}
                helper={`Signal ${contradiction.scoreBreakdown.temporalConflict.signal.toFixed(2)}`}
              />
              <MetricTile
                label="Hedge penalty"
                value={formatContribution(
                  contradiction.scoreBreakdown.hedgePenalty.contribution,
                )}
                helper={`Signal ${contradiction.scoreBreakdown.hedgePenalty.signal.toFixed(2)}`}
              />
              <MetricTile
                label="Self-correction penalty"
                value={formatContribution(
                  contradiction.scoreBreakdown.selfCorrectionPenalty.contribution,
                )}
                helper={`Signal ${contradiction.scoreBreakdown.selfCorrectionPenalty.signal.toFixed(2)}`}
              />
              <MetricTile
                label="Deposition gap penalty"
                value={formatContribution(
                  contradiction.scoreBreakdown.depositionGapPenalty.contribution,
                )}
                helper={`Signal ${contradiction.scoreBreakdown.depositionGapPenalty.signal.toFixed(2)}`}
              />
              <MetricTile
                label="Specificity asymmetry"
                value={formatContribution(
                  contradiction.scoreBreakdown.asymmetricSpecificityPenalty.contribution,
                )}
                helper={`Signal ${contradiction.scoreBreakdown.asymmetricSpecificityPenalty.signal.toFixed(2)}`}
              />
              <MetricTile
                label="Final confidence"
                value={`${(contradiction.scoreBreakdown.confidence * 100).toFixed(0)}%`}
                helper={`Raw score ${contradiction.scoreBreakdown.rawScore.toFixed(2)}`}
              />
            </div>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>

      <CardFooter className="flex flex-col items-start gap-3 border-t border-border/60 bg-muted/18">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Match reasons
        </p>
        <div className="flex flex-wrap gap-2">
          {contradiction.matchReasons.map((reason) => (
            <Badge
              key={reason}
              variant="outline"
              className="bg-background px-3 py-1"
            >
              {reason}
            </Badge>
          ))}
        </div>
      </CardFooter>
    </Card>
  );
}

function ClaimPanel({
  answerExcerpt,
  claimText,
  depositionLabel,
  question,
  turnIndex,
}: {
  answerExcerpt: string;
  claimText: string;
  depositionLabel: string;
  question: string;
  turnIndex: number;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-md border border-border/80 bg-background p-5 shadow-[0_6px_14px_rgba(63,46,29,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {depositionLabel}
        </p>
        <Badge variant="outline">Turn {turnIndex + 1}</Badge>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
            Question
          </p>
          <p className="text-sm leading-7 text-foreground">{question}</p>
        </div>

        <div className="flex flex-col gap-1 rounded-md bg-muted/45 p-4">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
            Surfaced claim
          </p>
          <p className="text-sm leading-7 text-foreground">"{claimText}"</p>
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
            Answer excerpt
          </p>
          <p className="text-sm leading-7 text-foreground">{answerExcerpt}</p>
        </div>
      </div>
    </div>
  );
}

function LoadingResults() {
  return (
    <div className="flex flex-col gap-5">
      {ANALYSIS_STAGES.map((stage) => (
        <Card
          key={stage.title}
          className="overflow-hidden border border-border/80 bg-card shadow-[0_10px_24px_rgba(63,46,29,0.05)]"
        >
          <div className="h-1.5 w-full animate-pulse bg-muted" />
          <CardHeader className="gap-4">
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-7 w-20 rounded-full" />
              <Skeleton className="h-7 w-28 rounded-full" />
              <Skeleton className="h-7 w-24 rounded-full" />
            </div>
            <div className="flex items-start gap-4">
              <Skeleton className="size-11 shrink-0 rounded-md" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-7 w-3/4 rounded-md" />
                <Skeleton className="h-5 w-full rounded-md" />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 xl:grid-cols-2">
              <Skeleton className="h-48 rounded-md" />
              <Skeleton className="h-48 rounded-md" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
