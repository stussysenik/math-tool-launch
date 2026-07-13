# claim-verification

## ADDED Requirements

### Requirement: Tier-1 CAS verification service

The verifier sidecar SHALL check equational claims by SymPy equivalence over
`canonical` forms only, within a 2-second per-claim timeout, returning
`failed` on timeout, parse error, or non-equivalence — never a false `passed`.

#### Scenario: Equivalent forms pass regardless of shape

- **WHEN** a claim relates `exp(3*x)*(2*x + 3*x**2)` to
  `2*x*exp(3*x) + 3*x**2*exp(3*x)` with relation `eq`
- **THEN** the verdict is `passed`

#### Scenario: Timeout fails safe

- **WHEN** simplification exceeds 2 seconds
- **THEN** the verdict is `failed` and the step is not rendered

### Requirement: Verdict caching by claim hash

The system SHALL cache verifier verdicts keyed by
`hash(lhs.canonical | rhs.canonical | relation | context)` so any claim is
verified at most once per tier.

#### Scenario: Repeated claim hits the cache

- **WHEN** a claim identical under the hash key was previously verified
- **THEN** the cached verdict is returned without invoking SymPy or Lean

### Requirement: Honest Tier-2 unavailability

Until the Lean toolchain lands, the `/certify` endpoint SHALL return
`unavailable` for every claim, and no UI surface may present a ✓✓ badge for
an `unavailable` or `pending` certificate.

#### Scenario: No fake certificates

- **WHEN** Tier-2 is unavailable
- **THEN** steps settle at the ✓ CAS-verified badge and never display ✓✓

### Requirement: Deployable verifier

The verifier SHALL ship with a Dockerfile suitable for Fly.io/Railway
deployment and SHALL be reachable by the factory via `VERIFIER_URL`.

#### Scenario: Container serves the contract

- **WHEN** the container starts with default configuration
- **THEN** `POST /verify` and `POST /certify` respond per the verifier contract
