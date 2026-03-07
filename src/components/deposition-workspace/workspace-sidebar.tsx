import {
  ArrowRightLeft,
  CheckCircle2,
  Circle,
  Clock3,
  LoaderCircle,
  TerminalSquare,
  TriangleAlert,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  ANALYSIS_STAGES,
  TYPE_ENTRIES,
  formatDateLabel,
} from '@/components/deposition-workspace/config';
import { MetricTile } from '@/components/deposition-workspace/metric-tile';
import type {
  PipelineLogEntry,
  PipelineStageProgress,
} from '@/lib/pipeline/progress';
import type { AnalyzeResponse } from '@/lib/schemas';
import { cn } from '@/lib/utils';

type WorkspaceSidebarProps = {
  canAnalyze: boolean;
  isAnalyzing: boolean;
  loadedTranscriptCount: number;
  logs: PipelineLogEntry[];
  meta: AnalyzeResponse['meta'] | null;
  onReset: () => void;
  onRun: () => void;
  stageProgress: PipelineStageProgress;
};

export function WorkspaceSidebar({
  canAnalyze,
  isAnalyzing,
  loadedTranscriptCount,
  logs,
  meta,
  onReset,
  onRun,
  stageProgress,
}: WorkspaceSidebarProps) {
  return (
    <aside className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-4 xl:self-start">
      <RunControlsCard
        canAnalyze={canAnalyze}
        isAnalyzing={isAnalyzing}
        loadedTranscriptCount={loadedTranscriptCount}
        onReset={onReset}
        onRun={onRun}
      />
      <StatusCard
        isAnalyzing={isAnalyzing}
        meta={meta}
        stageProgress={stageProgress}
      />
      <LogsCard logs={logs} />
      <LegendCard />
    </aside>
  );
}

function RunControlsCard({
  canAnalyze,
  isAnalyzing,
  loadedTranscriptCount,
  onReset,
  onRun,
}: Pick<
  WorkspaceSidebarProps,
  'canAnalyze' | 'isAnalyzing' | 'loadedTranscriptCount' | 'onReset' | 'onRun'
>) {
  return (
    <Card className="border border-border/80 bg-card shadow-[var(--panel-shadow)]">
      <CardHeader>
        <CardTitle className="text-lg">Run comparison</CardTitle>
        <CardDescription className="leading-6">
          Launch the contradiction check or restore the sample transcripts.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <Button type="button" size="lg" disabled={!canAnalyze || isAnalyzing} onClick={onRun}>
          {isAnalyzing ? (
            <>
              <LoaderCircle data-icon="inline-start" className="animate-spin" />
              Analyzing contradictions...
            </>
          ) : (
            <>
              <ArrowRightLeft data-icon="inline-start" />
              Analyze transcripts
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={isAnalyzing}
          onClick={onReset}
        >
          Reset sample
        </Button>

        <MetricTile
          compact
          label="Loaded"
          value={`${loadedTranscriptCount}/2`}
          helper="Transcript editors populated"
        />
      </CardContent>
    </Card>
  );
}

function StatusCard({
  isAnalyzing,
  meta,
  stageProgress,
}: Pick<WorkspaceSidebarProps, 'isAnalyzing' | 'meta' | 'stageProgress'>) {
  const activeCount = ANALYSIS_STAGES.filter(
    (stage) => stageProgress[stage.id].state === 'completed',
  ).length;
  const hasAnyRun = ANALYSIS_STAGES.some(
    (stage) => stageProgress[stage.id].state !== 'pending',
  );

  if (!isAnalyzing && !meta && !hasAnyRun) {
    return null;
  }

  return (
    <Card className="border border-primary/15 bg-card shadow-[0_10px_24px_rgba(63,46,29,0.05)]">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          {isAnalyzing ? (
            <LoaderCircle className="animate-spin text-primary" />
          ) : (
            <Clock3 className="text-primary" />
          )}
          Analysis status
        </CardTitle>
        <CardDescription>
          {isAnalyzing
            ? 'Each stage below is driven by live backend events from the current run.'
            : 'The last run stays visible here with stage timings and completion status.'}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {meta ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            <MetricTile compact label="Provider" value={meta.provider.toUpperCase()} />
            <MetricTile compact label="Witness" value={meta.witnessName ?? 'Unknown'} />
            <MetricTile
              compact
              label="Deposition A"
              value={formatDateLabel(meta.depositionDates.A)}
            />
            <MetricTile
              compact
              label="Deposition B"
              value={formatDateLabel(meta.depositionDates.B)}
            />
          </div>
        ) : null}

        <div className="grid gap-3">
          {ANALYSIS_STAGES.map((stage) => {
            const StageIcon = stage.icon;
            const progress = stageProgress[stage.id];
            const isActive = progress.state === 'active';
            const isCompleted = progress.state === 'completed';
            const isFailed = progress.state === 'failed';

            return (
              <div
                key={stage.id}
                className={cn(
                  'flex items-start gap-3 rounded-md border p-4 transition-colors',
                  isActive && 'border-primary/20 bg-primary/6',
                  isCompleted && 'border-emerald-200 bg-emerald-50/60',
                  isFailed && 'border-destructive/20 bg-destructive/5',
                  progress.state === 'pending' && 'border-border/80 bg-background',
                )}
              >
                <div
                  className={cn(
                    'mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-md',
                    isActive && 'bg-primary/12 text-primary',
                    isCompleted && 'bg-emerald-100 text-emerald-700',
                    isFailed && 'bg-destructive/10 text-destructive',
                    progress.state === 'pending' && 'bg-muted text-muted-foreground',
                  )}
                >
                  <StageIcon />
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{stage.title}</p>
                    <StageStateBadge state={progress.state} />
                    {progress.durationMs !== null ? (
                      <Badge variant="outline">{progress.durationMs} ms</Badge>
                    ) : null}
                  </div>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {progress.message ?? stage.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {meta ? (
          <MetricTile
            compact
            label="Completed"
            value={`${activeCount}/${ANALYSIS_STAGES.length}`}
            helper={`Total runtime ${meta.timingsMs.total} ms`}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function StageStateBadge({
  state,
}: {
  state: PipelineStageProgress[keyof PipelineStageProgress]['state'];
}) {
  if (state === 'active') {
    return (
      <Badge className="border-primary/15 bg-primary/10 text-primary">
        <LoaderCircle className="mr-1 size-3 animate-spin" />
        Running
      </Badge>
    );
  }

  if (state === 'completed') {
    return (
      <Badge className="border-emerald-200 bg-emerald-100 text-emerald-700">
        <CheckCircle2 className="mr-1 size-3" />
        Done
      </Badge>
    );
  }

  if (state === 'failed') {
    return (
      <Badge className="border-destructive/20 bg-destructive/10 text-destructive">
        <TriangleAlert className="mr-1 size-3" />
        Failed
      </Badge>
    );
  }

  return (
    <Badge variant="outline">
      <Circle className="mr-1 size-3" />
      Pending
    </Badge>
  );
}

function LogsCard({ logs }: Pick<WorkspaceSidebarProps, 'logs'>) {
  if (logs.length === 0) {
    return null;
  }

  return (
    <Card className="border border-border/80 bg-card shadow-[0_10px_24px_rgba(63,46,29,0.05)]">
      <Collapsible defaultOpen>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-lg">
                <TerminalSquare className="text-primary" />
                Pipeline logs
              </CardTitle>
              <CardDescription>
                Live backend messages from the current or most recent analysis run.
              </CardDescription>
            </div>

            <CollapsibleTrigger
              render={<Button variant="outline" size="sm" className="shrink-0" />}
            >
              Toggle
            </CollapsibleTrigger>
          </div>
        </CardHeader>

        <CollapsibleContent>
          <CardContent>
            <div className="max-h-[22rem] space-y-2 overflow-y-auto rounded-md border border-border/80 bg-background p-3">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-md border border-border/70 bg-card px-3 py-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="font-mono text-[0.65rem]">
                      {entry.stage.toUpperCase()}
                    </Badge>
                    <Badge
                      className={cn(
                        'font-mono text-[0.65rem]',
                        entry.level === 'debug' &&
                          'border-zinc-300 bg-zinc-100 text-zinc-800',
                        entry.level === 'error' &&
                          'border-destructive/20 bg-destructive/10 text-destructive',
                        entry.level === 'warn' &&
                          'border-amber-200 bg-amber-100 text-amber-800',
                        entry.level === 'info' &&
                          'border-sky-200 bg-sky-100 text-sky-800',
                      )}
                    >
                      {entry.level.toUpperCase()}
                    </Badge>
                    <span className="font-mono text-[0.7rem] text-muted-foreground">
                      {new Intl.DateTimeFormat('en-US', {
                        hour: 'numeric',
                        minute: '2-digit',
                        second: '2-digit',
                      }).format(new Date(entry.timestamp))}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-xs leading-5 text-foreground">
                    {entry.message}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

function LegendCard() {
  return (
    <Card className="border border-border/80 bg-card shadow-[0_10px_24px_rgba(63,46,29,0.05)]">
      <CardHeader>
        <CardTitle className="text-lg">Contradiction legend</CardTitle>
        <CardDescription>
          The same colors are reused across badges, result accents, and evidence panels.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {TYPE_ENTRIES.map(([type, appearance]) => {
          const AppearanceIcon = appearance.icon;

          return (
            <div
              key={type}
              className="flex items-start gap-3 rounded-md border border-border/80 bg-background p-4"
            >
              <div
                className={cn(
                  'mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-md',
                  appearance.panelClassName,
                )}
              >
                <AppearanceIcon />
              </div>

              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    className={cn(
                      'border px-3 py-1',
                      appearance.badgeClassName,
                    )}
                  >
                    {appearance.label}
                  </Badge>
                </div>
                <p className="text-sm leading-6 text-muted-foreground">
                  {appearance.description}
                </p>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
