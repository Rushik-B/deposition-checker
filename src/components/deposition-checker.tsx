'use client';

import { useEffect, useRef, useState } from 'react';
import { CircleAlert } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import {
  ANALYSIS_STAGES,
  type DepositionCheckerProps,
  type TranscriptSlot,
} from '@/components/deposition-workspace/config';
import { ResultsPanel } from '@/components/deposition-workspace/results-panel';
import { TranscriptEditorCard } from '@/components/deposition-workspace/transcript-editor-card';
import { WorkspaceHeader } from '@/components/deposition-workspace/workspace-header';
import { WorkspaceSidebar } from '@/components/deposition-workspace/workspace-sidebar';
import {
  createInitialStageProgress,
  type AnalyzeStreamEvent,
  type PipelineLogEntry,
  type PipelineStageEvent,
  type PipelineStageId,
  type PipelineStageProgress,
} from '@/lib/pipeline/progress';
import type { AnalyzeResponse, TranscriptUploadResponse } from '@/lib/schemas';

function filenameFromContentDisposition(header: string | null): string | null {
  if (!header) {
    return null;
  }

  const encodedMatch = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (encodedMatch?.[1]) {
    return decodeURIComponent(encodedMatch[1]);
  }

  const plainMatch = header.match(/filename="([^"]+)"/i);
  return plainMatch?.[1] ?? null;
}

function stageFromTimings(results: AnalyzeResponse): PipelineStageProgress {
  return {
    normalize: {
      state: 'completed',
      durationMs: results.meta.timingsMs.normalize,
      message: 'Transcript structure is ready for claim extraction.',
    },
    extract: {
      state: 'completed',
      durationMs: results.meta.timingsMs.extract,
      message: 'Claims extracted and deduplicated.',
    },
    match: {
      state: 'completed',
      durationMs: results.meta.timingsMs.match,
      message: 'Candidate contradiction pairs are ready for classification.',
    },
    classify: {
      state: 'completed',
      durationMs: results.meta.timingsMs.classify,
      message: 'Candidate pairs have been typed and filtered.',
    },
    score: {
      state: 'completed',
      durationMs: results.meta.timingsMs.score,
      message: 'Scoring complete. Results are ready for review.',
    },
  };
}

function applyStageEvent(
  current: PipelineStageProgress,
  event: PipelineStageEvent,
): PipelineStageProgress {
  return {
    ...current,
    [event.stage]: {
      durationMs: event.durationMs ?? current[event.stage].durationMs,
      message: event.message,
      state:
        event.status === 'started'
          ? 'active'
          : event.status === 'failed'
            ? 'failed'
            : 'completed',
    },
  };
}

export function DepositionChecker({
  initialTranscriptA,
  initialTranscriptB,
}: DepositionCheckerProps) {
  const [transcriptA, setTranscriptA] = useState(initialTranscriptA);
  const [transcriptB, setTranscriptB] = useState(initialTranscriptB);
  const [expandedSlot, setExpandedSlot] = useState<TranscriptSlot | null>(null);
  const [results, setResults] = useState<AnalyzeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<TranscriptSlot | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isExportingMarkdown, setIsExportingMarkdown] = useState(false);
  const [activeStageId, setActiveStageId] = useState<PipelineStageId>('normalize');
  const [stageProgress, setStageProgress] = useState<PipelineStageProgress>(
    createInitialStageProgress,
  );
  const [pipelineLogs, setPipelineLogs] = useState<PipelineLogEntry[]>([]);
  const inputARef = useRef<HTMLInputElement>(null);
  const inputBRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isAnalyzing) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      resultsRef.current?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [isAnalyzing]);

  const canAnalyze = transcriptA.trim().length > 0 && transcriptB.trim().length > 0;
  const loadedTranscriptCount =
    Number(transcriptA.trim().length > 0) + Number(transcriptB.trim().length > 0);
  const activeStage =
    ANALYSIS_STAGES.find((stage) => stage.id === activeStageId) ?? ANALYSIS_STAGES[0];
  const meta = results?.meta ?? null;

  const clearAnalysisOutput = () => {
    setResults(null);
    setError(null);
    setIsExportingMarkdown(false);
    setActiveStageId('normalize');
    setStageProgress(createInitialStageProgress());
    setPipelineLogs([]);
  };

  const updateTranscript = (slot: TranscriptSlot, value: string) => {
    clearAnalysisOutput();

    if (slot === 'A') {
      setTranscriptA(value);
      return;
    }

    setTranscriptB(value);
  };

  const resetToSample = () => {
    setTranscriptA(initialTranscriptA);
    setTranscriptB(initialTranscriptB);
    setExpandedSlot(null);
    setResults(null);
    setError(null);

    setIsAnalyzing(false);
    setIsExportingMarkdown(false);
    setActiveStageId('normalize');
    setStageProgress(createInitialStageProgress());
    setPipelineLogs([]);
  };

  const runAnalysis = async () => {
    if (!canAnalyze || isAnalyzing) {
      return;
    }

    setError(null);
    setResults(null);
    setIsAnalyzing(true);
    setActiveStageId('normalize');
    setStageProgress(createInitialStageProgress());
    setPipelineLogs([]);
    let latestStageId: PipelineStageId = 'normalize';

    try {
      const response = await fetch('/api/analyze/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          transcriptA,
          transcriptB,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? 'Analysis failed.');
      }

      if (!response.body) {
        throw new Error('Analysis stream did not return a body.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalResult: AnalyzeResponse | null = null;

      const processLine = (line: string) => {
        if (!line.trim()) {
          return;
        }

        const event = JSON.parse(line) as AnalyzeStreamEvent;

        if (event.type === 'stage') {
          latestStageId = event.stage;
          setActiveStageId(event.stage);
          setStageProgress((current) => applyStageEvent(current, event));
          return;
        }

        if (event.type === 'log') {
          setPipelineLogs((current) => [...current, event.entry]);
          return;
        }

        if (event.type === 'result') {
          finalResult = event.data;
          setResults(event.data);
          setStageProgress(stageFromTimings(event.data));
          setActiveStageId('score');
          return;
        }

        throw new Error(event.error);
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        lines.forEach(processLine);
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        processLine(buffer);
      }

      if (!finalResult) {
        throw new Error('Analysis completed without returning a result.');
      }
    } catch (analysisError) {
      setStageProgress((current) =>
        applyStageEvent(current, {
          stage: latestStageId,
          status: 'failed',
          message: 'Analysis terminated unexpectedly.',
          type: 'stage',
        }),
      );
      setPipelineLogs((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          level: 'error',
          message:
            analysisError instanceof Error
              ? analysisError.message
              : 'Analysis failed unexpectedly.',
          stage: latestStageId,
          timestamp: new Date().toISOString(),
        },
      ]);
      setResults(null);
      setError(
        analysisError instanceof Error
          ? analysisError.message
          : 'Analysis failed unexpectedly.',
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleTranscriptUpload = async (slot: TranscriptSlot, file: File) => {
    setError(null);
    setUploadingSlot(slot);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch('/api/transcribe', {
        method: 'POST',
        body: formData,
      });
      const payload = (await response.json()) as TranscriptUploadResponse & { error?: string };

      if (!response.ok || !payload.transcript) {
        throw new Error(payload.error ?? 'Transcript import failed.');
      }

      updateTranscript(slot, payload.transcript);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : 'Transcript import failed unexpectedly.',
      );
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleExportMarkdown = async () => {
    if (!results || isAnalyzing || isExportingMarkdown) {
      return;
    }

    setError(null);
    setIsExportingMarkdown(true);

    try {
      const response = await fetch('/api/analyze/markdown', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          results,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? 'Markdown export failed.');
      }

      const markdownBlob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(markdownBlob);
      const downloadLink = document.createElement('a');
      downloadLink.href = downloadUrl;
      downloadLink.download =
        filenameFromContentDisposition(response.headers.get('content-disposition')) ??
        'deposition-analysis.md';
      document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => {
        window.URL.revokeObjectURL(downloadUrl);
      }, 1000);
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : 'Markdown export failed unexpectedly.',
      );
    } finally {
      setIsExportingMarkdown(false);
    }
  };

  return (
    <section className="w-full">
      <div className="flex min-h-screen flex-col gap-6 px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8 xl:px-10">
        <WorkspaceHeader />

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="flex min-w-0 flex-col gap-6">
            <section className="grid gap-6 2xl:grid-cols-2">
              <TranscriptEditorCard
                slot="A"
                title="Baseline deposition"
                description="Load the earlier or anchor testimony here for side-by-side review."
                value={transcriptA}
                onChange={(value) => updateTranscript('A', value)}
                isExpanded={expandedSlot === 'A'}
                onUploadClick={() => inputARef.current?.click()}
                inputRef={inputARef}
                isUploading={uploadingSlot === 'A'}
                disabled={isAnalyzing}
                onCollapse={() => setExpandedSlot(null)}
                onExpand={() => setExpandedSlot('A')}
                onFileChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void handleTranscriptUpload('A', file);
                  }
                  event.target.value = '';
                }}
              />

              <TranscriptEditorCard
                slot="B"
                title="Comparison deposition"
                description="Use the later or competing testimony here to compare against the baseline."
                value={transcriptB}
                onChange={(value) => updateTranscript('B', value)}
                isExpanded={expandedSlot === 'B'}
                onUploadClick={() => inputBRef.current?.click()}
                inputRef={inputBRef}
                isUploading={uploadingSlot === 'B'}
                disabled={isAnalyzing}
                onCollapse={() => setExpandedSlot(null)}
                onExpand={() => setExpandedSlot('B')}
                onFileChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void handleTranscriptUpload('B', file);
                  }
                  event.target.value = '';
                }}
              />
            </section>

            {error ? (
              <Alert variant="destructive">
                <CircleAlert />
                <AlertTitle>Workspace error</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {meta?.degradedModes.length ? (
              <Alert>
                <CircleAlert />
                <AlertTitle>Degraded mode detected</AlertTitle>
                <AlertDescription>
                  {meta.degradedModes.join(', ')}. Review surfaced contradictions with
                  extra caution for this run.
                </AlertDescription>
              </Alert>
            ) : null}

            <Separator />

            <div ref={resultsRef} className="scroll-mt-24">
              <ResultsPanel
                activeStage={activeStage}
                isExportingMarkdown={isExportingMarkdown}
                isAnalyzing={isAnalyzing}
                onExportMarkdown={() => {
                  void handleExportMarkdown();
                }}
                results={results}
              />
            </div>
          </div>

          <WorkspaceSidebar
            canAnalyze={canAnalyze}
            isAnalyzing={isAnalyzing}
            loadedTranscriptCount={loadedTranscriptCount}
            logs={pipelineLogs}
            meta={meta}
            onReset={resetToSample}
            onRun={() => {
              void runAnalysis();
            }}
            stageProgress={stageProgress}
          />
        </div>
      </div>
    </section>
  );
}
