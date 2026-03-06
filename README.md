# Deposition Contradiction Detector

Production-ready Next.js implementation of the deposition contradiction take-home.

## Stack

- Next.js 16 App Router
- Vercel AI SDK with `@ai-sdk/google`
- Optional Anthropic swap via env var
- Zod-validated structured outputs
- Deterministic scoring with Vitest coverage for the non-LLM logic

## Run

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment

Set one provider for analysis:

```bash
LLM_PROVIDER=gemini
GOOGLE_GENERATIVE_AI_API_KEY=...
```

Or:

```bash
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=...
```

Audio transcription always uses Gemini and needs `GOOGLE_GENERATIVE_AI_API_KEY`.

## Architecture

```text
Transcripts
  -> Normalize (deterministic)
  -> Extract claims (LLM with heuristic fallback)
  -> Match pairs (deterministic prefilter + LLM selection)
  -> Classify (pairwise LLM with heuristic fallback)
  -> Score (deterministic)
```

The scoring layer is fully algorithmic. Confidence is derived from:

- contradiction type base weight
- topic alignment
- specificity
- temporal conflict
- hedge penalty
- self-correction penalty
- deposition-gap penalty

## Scripts

- `npm run dev`
- `npm run build`
- `npm run start`
- `npm run typecheck`
- `npm run test`

## Notes

- The home page ships with the sample Marcus Webb transcripts preloaded.
- If no LLM API key is configured, the pipeline falls back to heuristic extraction, matching, and classification and reports degraded modes in the API response and UI.
- The transcription route accepts common audio MIME types and sends the uploaded file through Gemini using the AI SDK file-input pattern.
