# Design — Phase 1 verified engine

## Context

The claim-chain contract (`packages/core-domain`, `docs/design/verifier-contract.mdx`)
is frozen: dual-encoded expressions (`latex` display / `canonical` SymPy form),
per-step justification (`rule` machine id + `cite` human citation), tiered
verification state, refusal as first-class outcome. Everything in this change
composes around that JSON. Implementer note: read ADR-0001..0003 first; they
are the constitution, this document is the wiring diagram.

## Goals / Non-Goals

**Goals:** streaming verified walkthrough end-to-end; eval scoring as CI gate;
performance architecture locked in from the first page (retrofitting perf is
how bloat wins).
**Non-goals:** Lean proof search, memory loop, auth/payments, native.

## Decisions

### D1 — Pipeline algorithm: verifier-guided rejection sampling (not RL)

`generate(problem)`: classify → if unverifiable class, emit `refused` chain
with a human-quality reason. Else propose the next step as k=3 candidates
(temp 0, cheap fast model — Cerebras-class; provider behind AI Gateway), batch
Tier-1 verify all k in one `/verify` call, stream the first passing candidate,
resample only the failed edge (max 3 rounds/step, max 24 steps/chain; on
exhaustion emit `refused` with reason "could not verify a complete solution" —
**never** stream an unverified step). This is search with a deterministic
oracle; no training loop, no reward model.

### D2 — Streaming vs verification: CAS gates the stream, Lean flips badges

SSE events: `step` (only after Tier-1 pass — render gate holds server-side, the
client never even receives an unverified step), `badge` (`stepId`,
`tier2Lean: certified|failed|unavailable`, async after Lean attempt/cache hit),
`final`, `refusal`. UI shows ◌ → ✓✓ flips as certificates land. Tier-2 verdicts
cached by `hash(lhs.canonical | rhs.canonical | relation | context)` in
Postgres (single `verdict_cache` table; claim proved once, ever). Until the
Lean toolchain lands, `/certify` returns `unavailable` and badges settle at ✓.

### D3 — Effect.ts boundary

Effect owns the factory internals: typed errors
(`ClassifyError | GenError | VerifyTimeout | ExhaustedRetries`), per-call
timeouts, bounded retries with backoff on LLM/sidecar calls, resource-scoped
fetch. The package's public surface is plain Promise/AsyncIterable — Next.js
route handlers and React never see Effect types.

### D4 — Client state split (from the user's performance spec)

- **TanStack Query**: server state (solution fetches, corpus browsing). Never
  copied into a store.
- **Zustand**: cross-cutting UI state only (theme, input mode), consumed via
  granular selectors (`useStore(s => s.slice)`).
- **XState v5**: exactly one machine — the walkthrough session
  (`idle → classifying → streaming → { solved | refused | failed }`, with
  per-step badge sub-events). A streamed, badge-flipping, refusable session is
  genuinely statechart-shaped; nothing else in Phase 1 is.
- **RSC-default**: the walkthrough page is a server shell + one client island
  (the chain stream consumer). KaTeX renders server-side where content is
  static (solution replays), client-side only for live streams. Suspense +
  PPR for the shell; React Compiler already enabled.

### D5 — Styling: UnoCSS stays (user override 2026-07-13 pm, PINNED)

Decision history, recorded so it stops moving: Tailwind → UnoCSS → Tailwind
(morning performance spec) → **UnoCSS** (explicit user override, same day,
via AskUserQuestion — third and final flip; pinned for the phase). `apps/web`
keeps `uno.config.ts` (presetWind + attributify, tachyons-style shortcuts);
the three badge shortcuts stay config-as-code. Known cost, accepted
explicitly: no shadcn/ui ecosystem compatibility. Task 1.1 becomes verifying
the production build under UnoCSS (previously unverified) instead of a
migration. Recorded as amendment to ADR-0002.

### D6 — Lint/format: oxlint lints, Biome formats

The pasted spec proposes Biome for both; standing user convention mandates
oxlint as the lint gate. Resolution: Biome formatter (fast, zero-config,
replaces Prettier) + oxlint linting. No ESLint anywhere.

### D7 — Performance budgets (CI-enforced, not aspirational)

**Amended 2026-07-13 (implementation day 1):** the original flat "main chunk
≤100 kB gzipped" is unmeetable — an empty Next 15 + React 19 page measures
100.3 kB gzipped first-load (framework floor, measured before any app code).
Re-pinned as a split budget so CI ratchets both surfaces honestly:

- **Shared shell ≤105 kB gzipped** (first-load JS every route pays; floor
  100.3 kB, headroom for the root layout only).
- **Walkthrough route ≤170 kB gzipped first-load** (shell + KaTeX + XState +
  TanStack Query + Zustand + the stream island).

Any regression past either number fails CI. KaTeX fonts preloaded; zero CLS
on the walkthrough page (badge flips swap fixed-size elements, never reflow);
TanStack Virtual only where a list can exceed ~50 items (corpus browser —
chains are short by construction; virtualizing them would be cargo cult).
Lighthouse perf ≥95 on the walkthrough page with a 20-step chain.

### D8 — Eval scoring semantics

For non-refusal problems: submit `statementPrompt`, await final chain, compare
`finalAnswer.canonical` to `expected.canonical` **by SymPy equivalence via the
sidecar** (string equality is a correctness bug — `exp(3*x)*(2*x+3*x**2)` ≡
`2*x*exp(3*x)+3*x**2*exp(3*x)`). Categories: `lean-certified` (all steps ✓✓),
`cas-verified`, `refused`, `wrong` (final answer not equivalent — includes
solved-when-should-refuse), `error`. Gate: `wrong == 0` hard-fails CI;
`✓ or better ≥ 90%` is the Phase-1 done bar.

### D9 — The claim language must fit the maths (amendment, 2026-07-13 night)

The first live run of the engine against the corpus exposed that D1's claim
language could express only *one* shape of step — `simplify(lhs - rhs) == 0` —
and maths has more. Each gap refused an entire class of problem, and each
refusal was reported as the engine's mathematical judgement rather than as our
own weakness. That made the `refused` bucket a liar, which is the one thing the
scoreboard may not be.

1. **`solution-set` relation.** `x = 2` as an `eq` claim asserts the *expression*
   x equals the expression 2 — false for every x but 2. A correct solve-for-x
   step therefore had no expressible claim, so every such chain exhausted and
   refused; the corpus's quadratic was refused. lhs is `Eq(...)` in one unknown,
   rhs the `FiniteSet` of ALL roots, decided by `solveset`.
2. **Indefinite integrals compare up to a constant.** `∫f dx = F` *asserts*
   `F' = f`, so F is fixed only up to an additive constant. Literal equality
   demanded the model match SymPy's private choice of that constant (zero),
   making `∫2x dx = x² + C` — the textbook answer — the one form guaranteed to
   fail. Now decided by differentiating both sides. **Read from the claim's
   shape, not from a relation the generator must remember to pick**: a label the
   model selects is a label it can forget, and this is the difference between
   correct-by-construction and correct-if-the-prompt-holds.
3. **`simplify` is a semi-decision procedure.** Non-zero means "I could not show
   this is zero", not "this is nonzero", and Tier-1's two-valued verdict
   collapses that into `failed`. Euler's formula was the proof: `exp(I*pi/6) ==
   sqrt(3)/2 + I/2` came back failed. Fixed with an `expand_complex` fallback.
   Failing closed stays right — a badge we cannot defend is worse than a refusal
   — but **every new class of true-claim-we-cannot-decide is a bug, not a limit.**

D8 is amended: an antiderivative is compared to the corpus answer *up to a
constant* (`expected.upToConstant`), or an engine answering `x**2 + C` against
`x**2` scores `wrong` and fails the build for being right. Stated in the corpus,
never inferred from `expected.variable` — that field merely names the argument
and is set on 26 differentiation/ODE/Laplace answers, where an answer off by a
constant is simply wrong. Inferring it would have silently graded those correct.

### D10 — The engine must know what it was asked (amendment, 2026-07-13 night)

Chain termination hung entirely on the model's `isFinal` flag. When the model
forgot it, the loop demanded steps for a solution that was already finished,
exhausted, and refused — observed live, discarding six verified steps ending in
the correct antiderivative. `solve()` held only the natural-language prompt, so
it could not tell a finished answer from a finished sub-step.

The classifier now also returns the problem in SymPy form (the **goal**) — no
extra LLM call. On exhaustion, a step is the answer iff its lhs *is* the goal
(CAS-checked) and its rhs carries no unevaluated operator. Both halves are
required: without the goal check, a sub-integral resolved along the way is handed
back as the final answer. A chain that cannot prove it reached the goal still
refuses — confidently wrong remains the one unacceptable outcome.

## Risks / Trade-offs

- **ODE / Laplace claims are still unexpressible** (evidence, not speculation:
  3/3 ODEs and 2/3 Laplace problems refused in the pre-fix baseline). "y = C·e^{2x}
  solves this ODE" is the same shape of gap D9.1 closed for algebra — it needs a
  `satisfies` relation (substitute and check), and a general solution's arbitrary
  constants (`C1`, `C2`) need equality-up-to-choice-of-constants. Deliberately NOT
  built on inference: an unsound relation is worse than a refusal. Next work.
- **Latency**: k=3 × Tier-1 round-trips per step. Mitigation: batch verify,
  sidecar co-located, verdict cache, stream steps as they clear (perceived
  latency is per-step, not per-chain).
- **SymPy `simplify` non-termination** on pathological forms: sidecar enforces
  a per-claim timeout (2 s) → verdict `failed` (safe direction: never render).
- **Classifier false-accepts** (word problem slips through): the chain then
  fails verification and exits as `refused` — degraded UX, never a wrong badge.

## Migration

Greenfield; no styling migration — UnoCSS stays (D5).

## Rejected alternatives (user-raised, resolved 2026-07-13 pm)

- **Temporal**: durable-workflow infra for a ~10 s streaming request; Effect
  already owns retries/timeouts (D3). Revisit only for genuinely long-running
  jobs (e.g. batch Lean certification).
- **Convex**: verdict cache is one table with point lookups; Postgres+Drizzle
  keeps data exportable and portable (user's own data-portability concern).
- **pyrefly adopted** (additive, not a rejection): type gate for
  `apps/verifier` alongside pytest (task 2.1).
- **Nuxt / Svelte / ReScript / homegrown framework** (raised 2026-07-13 on
  seeing the 100 kB framework floor; user delegated the call to the
  implementing agent): ReScript/Scala.js compile *to* React and reduce the
  floor by zero (Scala.js adds runtime); Nuxt trades ~25 kB of floor for a
  full apps/web + spec rewrite and 0% eval progress; a homegrown framework is
  the attempt-1..6 failure mode in its purest form. The floor is a
  rendering-layer commodity cost every competitor pays; the product layers
  (factory, verifier, contract, eval) are framework-agnostic and swappable
  later if ever genuinely needed. Next.js + React Compiler stands (ADR-0002);
  the real lesson landed in the D7 budget amendment. Do not reopen this phase.

## Open Questions

None blocking. Lean toolchain build-out is deliberately a follow-up change
(`add-lean-certification`) with the `/certify` interface already frozen here.
