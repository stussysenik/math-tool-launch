# factory-pipeline

## ADDED Requirements

### Requirement: Verifier-gated step generation

The factory SHALL generate solutions as claim chains where every step passes
Tier-1 (CAS) verification before it is emitted, using k-candidate rejection
sampling with per-edge resampling (k=3, max 3 rounds per step, max 24 steps
per chain). The factory SHALL NOT emit any step that has not passed Tier-1.

#### Scenario: Hallucinated step is resampled, never emitted

- **WHEN** a candidate step's claim fails Tier-1 verification
- **THEN** the factory discards it, requests up to k new candidates for that
  edge only, and emits the first passing candidate
- **AND** the failed candidate never appears in the SSE stream

#### Scenario: Retry exhaustion becomes an honest refusal

- **WHEN** an edge fails all candidates for 3 consecutive rounds
- **THEN** the factory terminates the chain with `outcome: "refused"` and a
  reason stating a fully verified solution could not be constructed

### Requirement: Unverifiable-class refusal

The factory SHALL classify incoming problems and refuse word problems and
proof-based questions with `outcome: "refused"` and a human-quality
`refusalReason` naming what is and is not supported.

#### Scenario: Word problem is refused before generation

- **WHEN** a user submits "A train leaves Boston at 60 mph…"
- **THEN** the factory emits a refusal chain without invoking step generation

### Requirement: Contract-conformant streaming output

The factory SHALL stream results as SSE events (`step`, `badge`, `final`,
`refusal`) whose payloads validate against the `packages/core-domain` schemas,
with every expression carrying both `latex` and `canonical` forms and every
step carrying a `justification.rule` machine id and `justification.cite`
human citation.

#### Scenario: Emitted chain validates against the contract

- **WHEN** any chain completes (solved or refused)
- **THEN** reassembling its events produces JSON that passes
  `ClaimChainSchema.safeParse`

### Requirement: Effect confinement and provider-swappable inference

The factory SHALL implement its pipeline with Effect.ts (typed errors, bounded
retries, per-call timeouts) while exposing only Promise/AsyncIterable public
APIs, and SHALL route all LLM calls through the AI SDK so the provider is
swappable via environment configuration alone.

#### Scenario: Provider swap requires no code change

- **WHEN** the operator changes the configured model/provider env var
- **THEN** the pipeline runs unchanged against the new provider
