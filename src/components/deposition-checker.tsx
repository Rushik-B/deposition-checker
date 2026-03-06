'use client';

import { useRef, useState, useTransition } from 'react';

import type { AnalyzeResponse, ContradictionType, ScoredContradiction } from '@/lib/schemas';

type DepositionCheckerProps = {
  initialTranscriptA: string;
  initialTranscriptB: string;
};

type TranscriptSlot = 'A' | 'B';

function getTypeClass(type: ContradictionType): string {
  switch (type) {
    case 'DIRECT':
      return 'result-card direct';
    case 'INFERENTIAL':
      return 'result-card inferential';
    case 'FALSE_POSITIVE':
      return 'result-card false-positive';
  }
}

function formatContribution(value: number): string {
  const prefix = value >= 0 ? '+' : '';
  return `${prefix}${value.toFixed(2)}`;
}

function ResultCard({ contradiction }: { contradiction: ScoredContradiction }) {
  const confidencePercent = Math.round(contradiction.confidence * 100);

  return (
    <article className={getTypeClass(contradiction.type)}>
      <header className="result-card-header">
        <div className="badge-row">
          <span className="badge type-badge">{contradiction.type}</span>
          <span className="badge neutral-badge">{contradiction.severity}</span>
          <span className="badge neutral-badge">{confidencePercent}% confidence</span>
        </div>
        <p className="result-reasoning">{contradiction.reasoning}</p>
      </header>

      <div className="claim-block">
        <div>
          <p className="claim-label">Deposition A</p>
          <p className="claim-text">"{contradiction.claimA.claimText}"</p>
        </div>
        <div>
          <p className="claim-label">Deposition B</p>
          <p className="claim-text">"{contradiction.claimB.claimText}"</p>
        </div>
      </div>

      <details className="score-details">
        <summary>Score breakdown</summary>
        <dl className="score-grid">
          <div>
            <dt>Base</dt>
            <dd>{contradiction.scoreBreakdown.base.toFixed(2)}</dd>
          </div>
          <div>
            <dt>Topic alignment</dt>
            <dd>{formatContribution(contradiction.scoreBreakdown.topicAlignment.contribution)}</dd>
          </div>
          <div>
            <dt>Specificity</dt>
            <dd>{formatContribution(contradiction.scoreBreakdown.specificity.contribution)}</dd>
          </div>
          <div>
            <dt>Temporal conflict</dt>
            <dd>{formatContribution(contradiction.scoreBreakdown.temporalConflict.contribution)}</dd>
          </div>
          <div>
            <dt>Hedge penalty</dt>
            <dd>{formatContribution(contradiction.scoreBreakdown.hedgePenalty.contribution)}</dd>
          </div>
          <div>
            <dt>Self-correction penalty</dt>
            <dd>
              {formatContribution(
                contradiction.scoreBreakdown.selfCorrectionPenalty.contribution,
              )}
            </dd>
          </div>
          <div>
            <dt>Deposition gap penalty</dt>
            <dd>
              {formatContribution(
                contradiction.scoreBreakdown.depositionGapPenalty.contribution,
              )}
            </dd>
          </div>
          <div>
            <dt>Final confidence</dt>
            <dd>{(contradiction.scoreBreakdown.confidence * 100).toFixed(0)}%</dd>
          </div>
        </dl>
      </details>
    </article>
  );
}

export function DepositionChecker({
  initialTranscriptA,
  initialTranscriptB,
}: DepositionCheckerProps) {
  const [transcriptA, setTranscriptA] = useState(initialTranscriptA);
  const [transcriptB, setTranscriptB] = useState(initialTranscriptB);
  const [results, setResults] = useState<AnalyzeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<TranscriptSlot | null>(null);
  const [isPending, startTransition] = useTransition();
  const inputARef = useRef<HTMLInputElement>(null);
  const inputBRef = useRef<HTMLInputElement>(null);

  const runAnalysis = async () => {
    setError(null);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          transcriptA,
          transcriptB,
        }),
      });

      const payload = (await response.json()) as AnalyzeResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? 'Analysis failed.');
      }

      setResults(payload);
    } catch (analysisError) {
      setResults(null);
      setError(
        analysisError instanceof Error
          ? analysisError.message
          : 'Analysis failed unexpectedly.',
      );
    }
  };

  const handleAnalyze = () => {
    startTransition(() => {
      void runAnalysis();
    });
  };

  const handleAudioUpload = async (slot: TranscriptSlot, file: File) => {
    setError(null);
    setUploadingSlot(slot);

    try {
      const formData = new FormData();
      formData.append('audio', file);

      const response = await fetch('/api/transcribe', {
        method: 'POST',
        body: formData,
      });
      const payload = (await response.json()) as { transcript?: string; error?: string };

      if (!response.ok || !payload.transcript) {
        throw new Error(payload.error ?? 'Transcription failed.');
      }

      if (slot === 'A') {
        setTranscriptA(payload.transcript);
        return;
      }

      setTranscriptB(payload.transcript);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : 'Audio upload failed unexpectedly.',
      );
    } finally {
      setUploadingSlot(null);
    }
  };

  const meta = results?.meta;

  return (
    <section className="app-card">
      <header className="hero">
        <div>
          <p className="eyebrow">Take-home implementation</p>
          <h1>Deposition Contradiction Detector</h1>
          <p className="hero-copy">
            A multi-stage analysis pipeline with deterministic confidence scoring and
            visible signal breakdowns.
          </p>
        </div>

        <div className="hero-actions">
          <button className="button button-primary" disabled={isPending} onClick={handleAnalyze} type="button">
            {isPending ? 'Analyzing...' : 'Analyze transcripts'}
          </button>
          <button
            className="button button-secondary"
            onClick={() => {
              setTranscriptA(initialTranscriptA);
              setTranscriptB(initialTranscriptB);
              setResults(null);
              setError(null);
            }}
            type="button"
          >
            Reset sample
          </button>
        </div>
      </header>

      <div className="transcript-grid">
        <section className="transcript-panel">
          <div className="panel-header">
            <div>
              <p className="panel-label">Deposition A</p>
              <h2>Earlier transcript</h2>
            </div>
            <button
              className="button button-ghost"
              disabled={uploadingSlot === 'A'}
              onClick={() => inputARef.current?.click()}
              type="button"
            >
              {uploadingSlot === 'A' ? 'Uploading audio...' : 'Upload audio'}
            </button>
            <input
              accept="audio/*"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  void handleAudioUpload('A', file);
                }
                event.target.value = '';
              }}
              ref={inputARef}
              type="file"
            />
          </div>
          <textarea
            className="transcript-input"
            onChange={(event) => setTranscriptA(event.target.value)}
            spellCheck={false}
            value={transcriptA}
          />
        </section>

        <section className="transcript-panel">
          <div className="panel-header">
            <div>
              <p className="panel-label">Deposition B</p>
              <h2>Later transcript</h2>
            </div>
            <button
              className="button button-ghost"
              disabled={uploadingSlot === 'B'}
              onClick={() => inputBRef.current?.click()}
              type="button"
            >
              {uploadingSlot === 'B' ? 'Uploading audio...' : 'Upload audio'}
            </button>
            <input
              accept="audio/*"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  void handleAudioUpload('B', file);
                }
                event.target.value = '';
              }}
              ref={inputBRef}
              type="file"
            />
          </div>
          <textarea
            className="transcript-input"
            onChange={(event) => setTranscriptB(event.target.value)}
            spellCheck={false}
            value={transcriptB}
          />
        </section>
      </div>

      {error ? <p className="feedback error">{error}</p> : null}

      {meta?.degradedModes.length ? (
        <section className="feedback warning">
          <strong>Degraded mode:</strong> {meta.degradedModes.join(', ')}
        </section>
      ) : null}

      {results ? (
        <section className="results-section">
          <header className="results-header">
            <div>
              <p className="eyebrow">Results</p>
              <h2>{results.contradictions.length} surfaced contradictions</h2>
            </div>
            <div className="meta-pills">
              <span className="meta-pill">Provider: {meta?.provider}</span>
              <span className="meta-pill">Claims: {meta?.counts.claimsA} / {meta?.counts.claimsB}</span>
              <span className="meta-pill">Pairs: {meta?.counts.candidatePairs}</span>
            </div>
          </header>

          <div className="result-list">
            {results.contradictions.map((contradiction) => (
              <ResultCard
                contradiction={contradiction}
                key={contradiction.id}
              />
            ))}
          </div>

          <footer className="pipeline-footer">
            <div className="pipeline-metric">
              <span>Normalize</span>
              <strong>{meta?.timingsMs.normalize}ms</strong>
            </div>
            <div className="pipeline-metric">
              <span>Extract</span>
              <strong>{meta?.timingsMs.extract}ms</strong>
            </div>
            <div className="pipeline-metric">
              <span>Match</span>
              <strong>{meta?.timingsMs.match}ms</strong>
            </div>
            <div className="pipeline-metric">
              <span>Classify</span>
              <strong>{meta?.timingsMs.classify}ms</strong>
            </div>
            <div className="pipeline-metric">
              <span>Score</span>
              <strong>{meta?.timingsMs.score}ms</strong>
            </div>
            <div className="pipeline-metric">
              <span>Total</span>
              <strong>{meta?.timingsMs.total}ms</strong>
            </div>
          </footer>
        </section>
      ) : null}
    </section>
  );
}
