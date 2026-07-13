# Tasks — add-phase1-verified-engine

Ordered for the implementing agent (Opus 4.8). Read `openspec/project.md`,
`docs/adr/0001..0003`, and `docs/design/verifier-contract.mdx` before task 1.
Every task ends with its verification command green; `pnpm check` green before
every commit. Do not touch anything outside a task's scope.

## 1. Tooling + styling migration (unblocks everything in apps/web)

- [x] 1.1 Verify `apps/web` production build under UnoCSS (stays per user
      override 2026-07-13 pm — design D5); enable attributify preset; fix any
      build breakage. Verify: `pnpm --filter @math/web build`.
      (Done: `@unocss/postcss` is ESM-only and Next requires CJS plugin
      resolution — fixed via `unocss.postcss.cjs` interop shim; badge
      shortcut rules verified present in built CSS.)
- [x] 1.2 Add Biome as formatter only (`biome format`); keep oxlint as linter;
      wire `format` + extend root `check`. Verify: `pnpm check`.
      (Done: `biome.json`; `format` + `format:check` scripts; root `check`
      runs lint → format:check → typecheck → test.)
- [x] 1.3 Add `@next/bundle-analyzer` and a CI-runnable budget assert
      (split budget per D7 amendment: shared shell ≤105 kB gzipped,
      walkthrough route ≤170 kB gzipped first-load). Verify: budget script
      passes on the current app and fails when threshold is set below
      current size.
      (Done: `scripts/assert-bundle-budget.mjs` — shell 99.9 kB of 105,
      walkthrough 116.3 kB of 170; fails when a budget is lowered under
      current size.)

## 2. Verifier hardening (independent of 1; parallelizable)

- [x] 2.1 Add per-claim 2 s timeout around `simplify` (process-safe, not
      `signal`-based inside the request thread) and a pytest suite covering:
      equivalent-forms pass, non-equivalence fails, parse-garbage fails,
      timeout fails. Add pyrefly as the type gate. Verify: `pytest
      apps/verifier` + `pyrefly check` clean.
      (Done: ProcessPoolExecutor w/ kill+rebuild on timeout; 7 tests green;
      pyrefly 0 errors.)
- [x] 2.2 Dockerfile (uvicorn, non-root) + `fly.toml` or Railway config.
      Verify: `docker build` + container answers `POST /verify`.
      (Done: non-root container built + curl-verified /verify and /certify.)
- [x] 2.3 Verdict cache: Postgres `verdict_cache(claim_hash pk, tier, verdict,
      created_at)` via Drizzle in a new `packages/db`; factory consults before
      calling the sidecar. Verify: unit test — second identical claim performs
      no HTTP call (mock transport).
      (Done: cachedVerifier port wrapper in factory + Drizzle store in
      packages/db; 4 cache tests incl. no-HTTP-on-hit and mixed-batch
      alignment; tier-2 "unavailable" deliberately not cached.)

## 3. Factory pipeline (`packages/factory`, new — the core)

- [x] 3.1 Scaffold package (Effect.ts, AI SDK, `@math/core-domain` dep);
      classifier: computational vs refuse (word/proof), with unit tests over
      the 2 corpus refusal controls + 6 authored edge cases. Verify: vitest.
      (Done: heuristic proof fast-path + LLM verdict; 8 classify tests.)
- [x] 3.2 Step generator: k=3 candidates via AI SDK (`generateObject` against
      a step JSON schema derived from `StepSchema`), temp 0, provider from
      env. Typed errors + timeouts + bounded retry via Effect. Verify: vitest
      with mocked model.
      (Done: AI SDK v7; Cerebras/GLM-Modal via env; retry×2 verified.)
- [x] 3.3 Rejection-sampling loop: batch Tier-1 verify k candidates in one
      `/verify` call; emit first pass; resample failed edge ≤3 rounds; chain
      cap 24 steps; exhaustion → refusal chain. Public API:
      `solve(problem: string): AsyncIterable<FactoryEvent>` (no Effect types
      exported). Verify: vitest with scripted verifier mock — hallucinated
      candidate never surfaces in emitted events.
      (Done: 5 solve tests — hallucination containment, schema-valid
      reassembly, exhaustion refusal, word-problem short-circuit, honest
      tier-2 badge.)
- [x] 3.4 SSE route handler in `apps/web` (`app/api/solve/route.ts`) bridging
      `solve()` to `step|badge|final|refusal` events; reassembled output
      passes `ClaimChainSchema.safeParse` (integration test). Verify: vitest +
      route test.
      (Done: encode/parse SSE helpers in factory; route test reassembles the
      stream and safeParse passes; 400 on malformed body.)

## 4. Walkthrough UI (depends on 3.4)

- [x] 4.1 Session machine (`packages/machines`): XState v5,
      `idle → classifying → streaming → solved|refused|failed`, with tests for
      the failure/retry path. Verify: vitest.
      (Done: packages/machines, 5 tests incl. retry-without-corruption and
      step-ignored-while-refused.)
- [x] 4.2 Walkthrough page: RSC/PPR shell + client stream island; KaTeX
      (fonts preloaded); fixed-size badge slots (zero CLS); refusal surface
      styled as guidance listing supported classes. Zustand (selectors) only
      for cross-cutting UI prefs; TanStack Query for any fetched (non-stream)
      data. Verify: Playwright — submit `differentiation-001` prompt against a
      mocked SSE route: steps appear sequentially, badges flip, no console
      errors; axe pass on the page.
      (Done: 3 Playwright tests green — stream+badges+console-clean,
      refusal-as-guidance, axe. KaTeX lazy-loaded (route 116 kB gz of 170);
      fonts self-hosted + preloaded. TanStack Query deliberately deferred:
      the page has no non-stream fetched data yet — wire it with the first
      real fetch (corpus browser) rather than shipping an unused provider.)
- [x] 4.3 Lighthouse CI on the walkthrough page with a 20-step fixture chain:
      perf ≥95, CLS = 0. Verify: `lhci` run in CI.
      (Done: /walkthrough/fixture renders 20 steps via server-side KaTeX
      (D4's static-replay path — client hydration swap was the CLS source);
      lhci asserts perf ≥95 + CLS 0 on both URLs, passing locally; CI wiring
      lands with 5.3.)

## 5. Eval scoring (depends on 3; the finish line)

- [x] 5.1 Implement `ENGINE_URL` mode in `eval/src/run.ts`: submit each
      problem, classify per spec (SymPy-equivalence via sidecar, refusal
      controls, `wrong`/`error`), print scoreboard, exit 1 on any `wrong`.
      Verify: vitest with mocked engine covering all five outcome classes.
      (Done: eval/src/score.ts + 17 tests; equivalence via sidecar only;
      honest refusals score `refused`, never `wrong`; gate = wrong>0.)
- [x] 5.2 Grow corpus to ≥60 problems (original, Boas/Kreyszig/OCW-style,
      ≥10% refusal controls, every canonical form checked against SymPy
      locally before commit). Verify: `pnpm eval` (corpus mode) green.
      (Done: 70 problems (18 seed + 52 new), 8 refusal controls (11.4%);
      all 46 new non-refusal answers mechanically SymPy-confirmed, 0 padded.)
- [x] 5.3 CI workflow: `pnpm check` + verifier pytest + budget assert + eval
      corpus validation on every push; eval engine-scoring job wired (may be
      manually triggered until the verifier is deployed). Verify: CI green on
      a no-op commit.
      (Done: .github/workflows/ci.yml — check/verifier/e2e jobs on push,
      eval-engine job behind workflow_dispatch with engine_url input.
      Verified for real: remote created 2026-07-13, first push ran CI green
      — verifier 21s, check 1m41s, e2e (Playwright + Lighthouse) 2m25s;
      eval-engine correctly skipped on push. Run 29260692200.)

## 7. Claim language (D9/D10 — found by the first live corpus run)

- [x] 7.1 `solution-set` relation: solving an equation had no expressible claim
      (`x = 2` as `eq` is false as an expression identity), so every solve-for-x
      chain exhausted and refused. Verify: pytest + live solve of
      `x^2 - 5x + 6 = 0`. (Done: live — 3 CAS-verified steps, `FiniteSet(2, 3)`;
      the model reached for the relation unprompted.)
- [x] 7.2 Indefinite integrals compare up to an additive constant, read from the
      claim's shape rather than a model-chosen label. `∫2x dx = x² + C` — the
      textbook answer — was the one form guaranteed to fail. Verify: pytest incl.
      wrong-antiderivative and definite-integral-with-a-constant still failing.
- [x] 7.3 `expand_complex` fallback: `simplify` will not take a complex exponential
      to rectangular form, so Euler's formula was reported unverifiable and every
      "express e^{iθ} as a+bi" problem refused. Verify: pytest + live verifier.
- [x] 7.4 Eval scores an antiderivative up to its constant (`upToConstant`, stated
      in the corpus, never inferred from `variable`). Verify: vitest, incl. the
      regression that a derivative answer off by +1 is still `wrong`.
- [x] 7.5 Classifier returns the problem's canonical form (the goal); exhaustion
      recovers a finished chain instead of binning it, iff a step's lhs *is* the
      goal. Verify: vitest (recovery + the sub-result that must still refuse);
      live classify → `Integral(x*exp(2*x), x)`.
- [ ] 7.6 ODE / Laplace claims (`satisfies` relation + arbitrary-constant equality).
      Evidence: 3/3 ODE and 2/3 Laplace refused in the pre-fix baseline — the same
      gap as 7.1, unbuilt because an unsound relation is worse than a refusal.

## 6. Exit criteria (Phase-1 done bar — do not declare done without all)

- [ ] 6.1 `pnpm eval` with live engine + verifier: **zero `wrong`**, ≥90% at
      ✓ or better, refusal controls refused.
      **Blocked on inference budget, not on code.** Cerebras free tier is
      5 req/min AND 150 req/hour; one problem costs ~5–15 requests, so 70 problems
      is 4–6 h of wall-clock spent almost entirely waiting on the hourly cap. The
      pre-fix baseline run (35/70 scored before it was stopped) read 26 ✓ /
      9 refused-or-error = 74%, below the 90% bar — and 5 of those 9 are the
      classes fixed in §7. Needs a paid key (or a second provider) to re-run.
- [x] 6.2 Real-browser run: a fresh user can paste a Boas-style problem and
      watch a verified chain stream with citations and badges.
      (Done: e2e/live-solve.spec.ts drives the *live* engine + verifier — no
      mock — and asserts every streamed step carries a badge, a machine rule id,
      and a non-blank human citation. Green on 5 runs across independent model
      draws. Two defects only a live run could surface:
      • Prose was printed raw, so the student read `\(\frac{d}{dx}(…)\)`. The
        generator writes inline LaTeX in its explanations because that is how
        anyone writes maths. Fixed by splitProse + MathProse (7 web unit tests).
        No mocked spec could ever have caught it: a mock carries hand-written
        latex, and KaTeX runs `throwOnError: false`, so a bad render is silent
        red text, not a console error. Hence the assertion that earns its keep —
        zero `.katex-error` nodes on output nobody hand-wrote.
      • The spec skipped itself and the suite still reported green: Playwright
        never loaded `.env.local`, so the key was absent. A test that cannot run
        is worse than no test. playwright.config.ts now loads it natively.
      Timing note: a solve is ~5s unthrottled and ~50s when the free tier's
      5 req/min cap makes the AI SDK back off — throttling, not a stall.)
- [x] 6.3 All ADR amendments recorded (UnoCSS pinned, Biome-formatter,
      pyrefly, bundle budget) — docs match reality.
      (Done: ADR-0002 Amendments section, incl. the split budget, framework
      re-litigation rejection, and AI SDK v7.)
