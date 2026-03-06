# Deposition Contradiction Detector — Implementation Plan

## Context

Take-home project for an internship. The starting point is a broken single-file React component that calls Claude directly from the frontend with one big prompt to find contradictions between two deposition transcripts. We're rebuilding it as a production-ready Next.js app with a multi-stage pipeline where confidence scoring is fully algorithmic (Edward's hard rule).

---

## Architecture Overview

```
Transcripts → [0. Normalize] → [1. Extract Claims] → [2. Match Pairs] → [3. Classify] → [4. Score]
                deterministic       LLM (Gemini)        LLM (Gemini)     LLM (Gemini)   deterministic
```

- **LLM**: Vercel AI SDK (`ai` + `@ai-sdk/google`), with `@ai-sdk/anthropic` as optional drop-in swap
- **Structured output**: AI SDK's `generateText` + `Output.object({ schema: zodSchema })` — validated by Zod natively, no manual JSON parsing
- **Scoring**: Pure algorithmic, 6 signals, fully deterministic
- **Audio**: Bonus feature, build if time permits after core pipeline works

---

## Project Structure

```
src/
├── app/
│   ├── page.tsx                    # Frontend (text input, results with score breakdown)
│   ├── layout.tsx
│   └── api/
│       ├── analyze/route.ts        # POST — orchestrates full pipeline
│       └── transcribe/route.ts     # POST — audio upload → Gemini → text (bonus)
├── lib/
│   ├── schemas.ts                  # All Zod schemas (Claim, Contradiction, API req/res)
│   ├── pipeline/
│   │   ├── normalizer.ts           # Stage 0: parse Q/A turns, extract dates
│   │   ├── extractor.ts            # Stage 1: LLM claim extraction
│   │   ├── matcher.ts              # Stage 2: LLM find contradiction pairs
│   │   ├── classifier.ts           # Stage 3: LLM classify DIRECT/INFERENTIAL/FALSE_POSITIVE
│   │   └── scorer.ts               # Stage 4: deterministic confidence scoring
│   ├── llm/
│   │   ├── model.ts                # Model factory — returns AI SDK model instance based on env var
│   │   └── prompts.ts              # All prompt templates
│   └── utils/
│       ├── hedging.ts              # Hedge phrase detection + scoring
│       ├── specificity.ts          # Specificity level → numeric mapping
│       ├── temporal.ts             # Time parsing, conflict detection, deposition gap
│       ├── overlap.ts              # Topic/entity overlap (Jaccard + keyword)
│       └── chunking.ts             # Turn windowing + claim dedup for long transcripts
tests/
├── scorer.test.ts
├── hedging.test.ts
├── specificity.test.ts
├── temporal.test.ts
└── overlap.test.ts
```

---

## Stage Details

### Stage 0: Transcript Normalization (`normalizer.ts`) — Deterministic

Parse raw transcript text into structured data before any LLM call.

- **Input**: raw transcript string + depositionId ("A" or "B")
- **Output**: `NormalizedTranscript { depositionId, date, witnessName, turns[] }`
- Parse header: extract witness name + date with regex
- Split into Q/A turns using `Q:` / `A:` markers
- Each turn gets: `turnIndex`, `question`, `answer`, `rawText`
- Normalize whitespace
- If date can't be parsed → set null, flag as degraded mode

### Stage 1: Claim Extraction (`extractor.ts`) — LLM

Extract atomic factual claims from each transcript independently.

- **Input**: one `NormalizedTranscript` at a time
- **Output**: `Claim[]` per transcript
- Process transcript A and B in parallel via `Promise.all`
- Each `Claim` has: `id`, `depositionId`, `turnIndex`, `question`, `answerExcerpt`, `claimText`, `topic`, `entities` (people/locations/objects), `timeRefs[]`, `polarity` (affirm/deny/uncertain), `specificity` (exact/approximate/vague), `hedges[]`, `selfCorrectionSignals[]`
- Prompt instructs: extract atomic claims (one statement = one claim), identify hedges and specificity, return empty array if no claims

### Stage 2: Contradiction Matching (`matcher.ts`) — LLM

Find candidate contradiction pairs across the two transcripts.

- **Input**: `claimsA[]` + `claimsB[]`
- **Output**: `CandidatePair[]` — each with `claimAId`, `claimBId`, `matchReasons[]`
- Send all claims to Gemini, ask it to identify pairs where the witness's story changed
- Prompt instructs: only pair claims about the same subject/event, explain why each pair was matched

### Stage 3: Classification (`classifier.ts`) — LLM

Classify each candidate pair into one of three types.

- **Input**: for each pair — claimA, claimB, their Q/A context, match reasons
- **Output**: `type` (DIRECT/INFERENTIAL/FALSE_POSITIVE), `reasoning`, `conflictingDimension`, `shouldSurface`
- Process each pair as a separate LLM call (progressive disclosure — classifier only sees the two claims + local context, not full transcripts)
- Prompt explicitly says: "Do NOT assign confidence or severity. Classification only."
- Pairs with `shouldSurface=false` get filtered out before scoring

### Stage 4: Confidence Scoring (`scorer.ts`) — Deterministic (NO LLM)

The key differentiator. Pure algorithmic confidence scoring.

```typescript
const BASE = { DIRECT: 0.58, INFERENTIAL: 0.42, FALSE_POSITIVE: 0.10 };

confidence = clamp(
  BASE[type]
  + 0.18 * topicAlignment          // 0..1, from topic match + entity overlap
  + 0.14 * min(specificityA, specB) // exact=1.0, approx=0.6, vague=0.3
  + 0.10 * temporalConflict        // 0..1, incompatible time refs
  - 0.16 * max(hedgeA, hedgeB)     // 0..1, "maybe"/"around"/"I think"
  - 0.10 * selfCorrectionScore     // 0..1, "I might have done both"
  - 0.06 * depositionGapPenalty,   // min(daysBetween / 365, 1)
  0.01, 0.99
);

severity = confidence >= 0.78 ? "HIGH" : confidence >= 0.52 ? "MEDIUM" : "LOW";
```

Each scored contradiction includes a `scoreBreakdown` showing every signal's contribution.

---

## LLM Layer (`llm/`)

### `model.ts` — the only place that knows which LLM to use

```typescript
import { google } from '@ai-sdk/google';
import { anthropic } from '@ai-sdk/anthropic';

export function getModel() {
  const provider = process.env.LLM_PROVIDER ?? 'gemini';
  if (provider === 'anthropic') return anthropic('claude-sonnet-4-6');
  return google('gemini-3.1-pro-preview');
}
```

That's the entire abstraction. Every pipeline stage calls `getModel()` and passes the result to `generateText`. Swapping providers = one env var change. No custom interface needed — the AI SDK already standardizes everything.

### How structured output works (AI SDK pattern)

```typescript
import { generateText, Output } from 'ai';
import { getModel } from '../llm/model';
import { z } from 'zod';

const { output } = await generateText({
  model: getModel(),
  system: 'You are a legal analyst...',
  prompt: buildExtractionPrompt(transcript),
  output: Output.object({ schema: ClaimArraySchema }),
  temperature: 0.1,
});
// output is fully typed and Zod-validated — no JSON.parse, no regex, no manual validation
```

### `prompts.ts`
- `buildExtractionPrompt(transcript)` — system: legal analyst, user: transcript turns, output: atomic claims
- `buildMatchingPrompt(claimsA, claimsB)` — find pairs with story changes across depositions
- `buildClassificationPrompt(claimA, claimB, context)` — classify pair type, progressive disclosure (only pair + local Q/A context)

---

## Utility Functions (`utils/`)

### `hedging.ts`
- Dictionary of hedge phrases with weights: strong (1.0): "I don't remember", "I'm not sure"; medium (0.7): "maybe", "might have", "I think"; weak (0.4): "around", "about", "roughly"
- `computeHedgeScore(hedges: string[]): number` → returns max weight found (0..1)

### `specificity.ts`
- `mapSpecificity(level): number` → exact=1.0, approximate=0.6, vague=0.3

### `temporal.ts`
- `parseTimeRef(ref: string): number | null` — parse "10pm"→22, "midnight"→24, "7:30"→19.5
- `computeTemporalConflict(claimA, claimB): number` — 0 if no time refs, otherwise based on hour difference
- `parseDepositionDate(str): Date | null` — parse "March 14, 2023"
- `computeGapDays(dateA, dateB): number | null`

### `overlap.ts`
- `jaccard(a: string[], b: string[]): number` — set similarity
- `computeTopicOverlap(claimA, claimB): number` — topic match (0.5) + entity jaccard (0.3) + keyword overlap (0.2)

---

## Handling Long Transcripts (Context Window Safety)

Real depositions run hundreds of pages. A naive "send everything to the LLM" approach blows up the context window. The pipeline is designed so this never happens:

### Where the risk lives

| Stage | Input size risk | Already safe? |
|-------|----------------|---------------|
| 0. Normalize | Deterministic, no LLM | Yes |
| 1. Extract | Full transcript → LLM | **No — must chunk** |
| 2. Match | All claims from both sides → LLM | **No — grows O(n)** |
| 3. Classify | One pair + local context → LLM | Yes (progressive disclosure) |
| 4. Score | Deterministic, no LLM | Yes |

### Strategy: Chunked Extraction (Stage 1)

Instead of sending the full transcript, split the normalized turns into **windows of ~40–50 Q/A turns** with ~5 turns of overlap (so claims spanning a chunk boundary aren't lost).

```typescript
function chunkTurns(turns: Turn[], windowSize = 40, overlap = 5): Turn[][] {
  const chunks: Turn[][] = [];
  for (let i = 0; i < turns.length; i += windowSize - overlap) {
    chunks.push(turns.slice(i, i + windowSize));
  }
  return chunks;
}
```

- Each chunk gets its own `generateText` call → returns `Claim[]`
- Merge all chunks' claims, deduplicate by `(turnIndex, claimText)` similarity (overlap zone may produce duplicates)
- This keeps every LLM call under ~8K tokens of input regardless of transcript length

### Strategy: Pre-filtered Matching (Stage 2)

If extraction produces 100+ claims per side, sending all of them to the matcher is wasteful and risky. Before the LLM call:

1. **Deterministic pre-filter**: compute `topicOverlap(claimA, claimB)` for every cross-pair using the same `overlap.ts` utility the scorer uses
2. **Keep only pairs above a threshold** (e.g., topic overlap > 0.15) — most pairs are about completely unrelated topics and can be discarded cheaply
3. **Batch the survivors**: if still too many, send to the matcher in batches of ~30 candidate pairs per LLM call

This means the matcher LLM only sees plausible pairs, not the full cartesian product.

### Token Budget Guard

Before any LLM call, estimate input size (`chars / 4` as rough token proxy). If over a configurable limit (default: 12K tokens), automatically chunk. This is a safety net — the chunking strategies above should prevent it from ever triggering.

---

## API Route (`api/analyze/route.ts`)

Orchestration endpoint. Flow:
1. Validate request with Zod
2. Create LLM provider
3. Run Stage 0 (normalize both transcripts)
4. Run Stage 1 (extract claims — parallel for A and B)
5. Run Stage 2 (match pairs)
6. Run Stage 3 (classify each pair — can batch with `Promise.all`)
7. Run Stage 4 (score all surfaced pairs)
8. Sort by confidence descending
9. Return `{ contradictions[], meta: { counts, timingsMs, degradedModes } }`

Track timing for each stage. Wrap in try/catch with partial result fallback.

---

## Frontend (`page.tsx`)

Keep the existing style. Changes:
- Replace hardcoded transcript constants with two `<textarea>` inputs
- Keep side-by-side layout for displaying pasted transcripts
- Keep color-coded result cards (red=DIRECT, amber=INFERENTIAL, gray=FALSE_POSITIVE)
- Add: confidence % badge on each card
- Add: severity badge (HIGH/MEDIUM/LOW)
- Add: expandable score breakdown showing each signal (+/- contributions)
- Add: pipeline metadata footer (claims extracted, pairs found, timing)
- Optional: audio file upload buttons that call `/api/transcribe` and populate textareas

---

## Tests (Vitest)

Unit tests for deterministic code only:

- **scorer.test.ts**: base scores by type, hedge penalty drops confidence, self-correction penalty, severity thresholds, clamping bounds
- **hedging.test.ts**: known phrases return correct weights, empty returns 0, unknown returns 0
- **specificity.test.ts**: all three mappings correct
- **temporal.test.ts**: time parsing ("10pm"→22, "midnight"→24), conflict scoring, date parsing, gap calculation
- **overlap.test.ts**: jaccard identity/disjoint/partial, topic overlap with same/different topics

---

## Expected Results on Sample Transcripts

| Pair | Expected Type | Expected Severity |
|------|--------------|-------------------|
| "home all evening" vs "went out briefly ~7:30" | DIRECT | MEDIUM-HIGH |
| "sleep at 10/10:30" vs "midnight, trouble sleeping" | INFERENTIAL | MEDIUM |
| "never heard of Daniel Cho" vs "knew of him, mutual friends" | DIRECT | MEDIUM |
| "never been to warehouse" vs "driven through that area" | FALSE_POSITIVE | LOW |
| "ordered pizza" vs "groceries" + "might have done both" | FALSE_POSITIVE | LOW |

---

## Build Order

1. Bootstrap Next.js project + install deps
2. `schemas.ts` — all Zod schemas (everything depends on this)
3. `utils/` — hedging, specificity, temporal, overlap
4. `scorer.ts` + tests — build and test together
5. `llm/model.ts` — AI SDK model factory (10 lines)
6. `llm/prompts.ts` — all prompt templates
7. `normalizer.ts` — transcript parsing
8. `extractor.ts` → `matcher.ts` → `classifier.ts` — pipeline stages
9. `api/analyze/route.ts` — wire everything together
10. `page.tsx` — frontend updates
11. End-to-end test with sample transcripts
12. `api/transcribe/route.ts` — audio bonus (if time)
13. README + .env.example + cleanup

---

## Env Vars

```
# Switch model with one line — AI SDK handles the rest
LLM_PROVIDER=gemini          # or "anthropic"

# Gemini (default)
GOOGLE_GENERATIVE_AI_API_KEY=...

# Claude (optional swap)
ANTHROPIC_API_KEY=...
```

### Dependencies

```bash
npm install ai @ai-sdk/google zod
npm install @ai-sdk/anthropic   # only needed if using Claude
```

## Verification

1. `npm run dev` starts the app
2. Paste the sample transcripts from context.md → click Analyze
3. Verify: 5 contradictions found, correctly typed, scores have breakdown
4. Verify: FALSE_POSITIVE pairs (pizza/groceries, warehouse) score LOW
5. Verify: DIRECT pairs (home/went out, Daniel Cho) score MEDIUM+
6. Run `npm test` — all scorer/utils tests pass
