# Add Phase 1: verified engine, streaming walkthrough, eval scoring

## Why

Six prior attempts at this product died the same death: impressive pipeline
backend, optional verification, no UI, no user (ADR-0001). Phase 0 (done)
inverted the order — contract, corpus, and docs exist before the engine. This
change builds the engine and its surface **against** that contract, with the
eval harness as the finish line: ≥90% of the corpus at ✓ CAS-verified or
better, **zero silently-wrong answers**.

## What Changes

- **`packages/factory`** (new): Effect.ts pipeline — intake → classify
  (computational | refuse) → k-candidate step generation (AI SDK, provider-
  swappable) → per-step Tier-1 verification via the sidecar → failed-edge
  resampling → `ClaimChain` SSE stream. Effect stays inside this package.
- **`apps/verifier`**: claim-hash verdict cache; Dockerfile for Fly.io/Railway;
  `/certify` remains honest-`unavailable` until the Lean toolchain lands.
- **`apps/web`**: walkthrough page — RSC shell + streamed client chain,
  KaTeX rendering, badge ladder (✓✓/✓/◌), honest refusal UI. Styling stays
  **UnoCSS** (explicit user override 2026-07-13 pm, superseding the morning
  Tailwind-v4 spec; pinned — see design D5). Zustand + TanStack Query + XState
  session machine.
  React Compiler, Suspense streaming, PPR; split bundle budget (shell ≤105 kB
  / walkthrough route ≤170 kB gzipped — D7 amendment; the flat 100 kB was
  below the measured framework floor).
- **`eval/`**: engine-scoring mode (`ENGINE_URL`) producing
  `% ✓✓ / % ✓ / % refused / % silently-wrong`; CI-gating; corpus grown to ≥60
  problems this change (target 200 by launch).
- **Tooling**: Biome adopted as **formatter only**; oxlint remains the linter
  (standing user convention); **pyrefly** type-checks `apps/verifier`.
  BREAKING: none (greenfield).

## Non-goals

Memory loop (DAG/FSRS), payments, public SEO solution pages, Expo/native, Lean
Mathlib toolchain build-out (separate change; `/certify` interface is fixed
here so it lands without contract churn).

## Impact

- Affected specs: `factory-pipeline`, `claim-verification`, `walkthrough-ui`,
  `eval-harness` (all new capabilities)
- Affected code: `packages/factory` (new), `apps/web`, `apps/verifier`, `eval/`
- New env: `ENGINE_URL`, `VERIFIER_URL`, `AI_GATEWAY_API_KEY` or
  `CEREBRAS_API_KEY`/`GLM_MODAL_KEY`
