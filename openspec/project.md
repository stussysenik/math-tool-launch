# Project Context

## Purpose

Verified math learning system. Phase 1: a **verified computation engine with a
streaming walkthrough surface** — user submits a clearly-stated computational
problem; the engine streams a minimal, definition-cited step chain where every
step is CAS-checked before render and Lean-certified asynchronously where
possible. Honest refusal of unverifiable problem classes is a first-class
outcome. Phase 2 (not in scope yet): skill DAG + FSRS memory loop.

Canonical product decisions live in `docs/adr/0001..0003`. The claim-chain JSON
contract lives in `docs/design/verifier-contract.mdx`, mirrored 1:1 by
`packages/core-domain`.

## Tech Stack

- pnpm workspaces + Turborepo, strict TypeScript everywhere
- `apps/web` — Next.js App Router, React 19, React Compiler, RSC-default,
  Suspense streaming, PPR; Tailwind CSS v4; Zustand (client UI state, granular
  selectors); TanStack Query (server state); XState v5 (walkthrough session
  machine only); KaTeX + Mafs
- `packages/core-domain` — Zod claim-chain contract (exists, tested)
- `packages/factory` — Effect.ts generation pipeline (Effect confined here)
- `apps/verifier` — Python FastAPI + SymPy (Tier 1), Lean 4 subprocess (Tier 2);
  deploys to Fly.io/Railway, never serverless
- `eval/` — corpus + scoring harness; the project progress bar
- LLM via Vercel AI SDK v6 / AI Gateway, provider-swappable (Cerebras, GLM/Modal)

## Project Conventions

### Code Style

oxlint (categories correctness/suspicious/perf = error) + `tsc --noEmit` strict,
both zero before handoff. Biome as formatter only. Minimal-essentialist diffs;
no drive-by refactors. Comments only for constraints code can't express.

### Architecture Patterns

- Data-oriented: state immutable, UI = f(state). The walkthrough UI is
  `render(ClaimChain)` — a pure function of contract JSON.
- The render gate is law: a step whose `tier1Cas !== "passed"` is never shown.
- Effect.ts never crosses into React. XState only for genuinely stateful flows.
- Server state never copied into client global state (TanStack Query owns it).
- ADR before code for any decision of consequence; `docs/` is the map.

### Testing

Vitest (unit, colocated `test/`), Playwright (e2e, `apps/web`), eval harness
(`pnpm eval`) as the semantic gate: any silently-wrong answer fails CI.

### Git Workflow

main-only until first deploy; atomic commits; `pnpm check` green before commit.

## Domain Context

Scope: computational math-methods-for-scientists problems (Boas/Kreyszig
universe). Verification ladder: ✓✓ Lean-certified / ✓ CAS-verified / ✗ refused.
Refusals cover word problems and proof-based questions. The one unforgivable
bug: wrong-with-a-badge.

## Important Constraints

- Token/scope discipline: this is attempt 7; prior attempts died of scope. No
  feature outside the active change's spec deltas.
- Lean+Mathlib is multi-GB and seconds-per-proof: async, cached by claim hash,
  never in a serverless function, never blocking the stream.
- Web-first + PWA. No Expo work until 10 users retain 4 weeks (ADR-0002).
- Main chunk bundle budget: 100 kB gzipped, CI-enforced.

## External Dependencies

- Inference: Cerebras / GLM-5.1 Modal keys (env: `.env.local`, never committed)
- Verifier host: Fly.io or Railway (Docker)
- Vercel for `apps/web`
