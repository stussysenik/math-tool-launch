# walkthrough-ui

## ADDED Requirements

### Requirement: Streaming verified walkthrough page

The web app SHALL provide a walkthrough page where a submitted problem streams
its claim chain step-by-step: an RSC/PPR static shell with a single client
island consuming the SSE stream, KaTeX-rendered claims, per-step definition
citations (`justification.cite`), and the badge ladder (◌ pending → ✓
CAS-verified → ✓✓ Lean-certified) flipping in place without layout shift.

#### Scenario: Steps appear verified, badges flip in place

- **WHEN** the factory streams a solved chain
- **THEN** each step renders only after arrival (already Tier-1-passed),
  showing ✓ with a ◌ certificate slot that flips to ✓✓ or settles at ✓
- **AND** badge flips cause zero cumulative layout shift

#### Scenario: Refusal is a designed surface

- **WHEN** the chain outcome is `refused`
- **THEN** the page presents the refusal reason and the supported problem
  classes — styled as guidance, not as an error state

### Requirement: Session statechart

The walkthrough client SHALL manage its lifecycle with a single XState v5
machine (`idle → classifying → streaming → solved | refused | failed`) so
impossible states (e.g. rendering steps while refused) are unrepresentable.

#### Scenario: Stream failure lands in a recoverable state

- **WHEN** the SSE connection drops mid-chain
- **THEN** the machine transitions to `failed` with a retry affordance and no
  partial-chain corruption

### Requirement: Performance architecture and budgets

The web app SHALL keep server state in TanStack Query, global client UI state
in Zustand behind granular selectors, default to Server Components with
Suspense streaming, and enforce in CI: shared-shell first-load JS ≤105 kB
gzipped, walkthrough-route first-load JS ≤170 kB gzipped (split budget per
design D7 amendment 2026-07-13 — the framework floor alone measures 100.3 kB),
and Lighthouse performance ≥95 on the walkthrough page with a 20-step chain.
KaTeX fonts SHALL be preloaded.

#### Scenario: Bundle budget blocks regressions

- **WHEN** a change pushes the shared shell over 105 kB gzipped or the
  walkthrough route over 170 kB gzipped first-load
- **THEN** CI fails before merge

### Requirement: UnoCSS styling

The web app SHALL use UnoCSS (presetWind + attributify, tachyons-style
shortcuts) with badge styles expressed as config-as-code shortcuts in
`uno.config.ts`. (User decision 2026-07-13 pm, pinned for the phase.)

#### Scenario: Styling builds and renders

- **WHEN** `apps/web` builds for production
- **THEN** the build succeeds and the badge shortcut classes render the
  ladder (✓✓/✓/◌) identically in dev and prod
