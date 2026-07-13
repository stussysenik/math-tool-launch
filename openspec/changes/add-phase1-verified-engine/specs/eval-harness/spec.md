# eval-harness

## ADDED Requirements

### Requirement: Engine scoring mode

With `ENGINE_URL` set, the harness SHALL submit every corpus problem to the
engine and classify each result as `lean-certified`, `cas-verified`,
`refused`, `wrong`, or `error`, comparing final answers to expectations by
SymPy equivalence via the verifier — never by string equality.

#### Scenario: Equivalent answer in different form scores correct

- **WHEN** the engine returns `exp(3*x)*(2*x + 3*x**2)` where the corpus
  expects `2*x*exp(3*x) + 3*x**2*exp(3*x)`
- **THEN** the problem scores `cas-verified` (or `lean-certified`), not `wrong`

#### Scenario: Solving a refusal-control problem scores wrong

- **WHEN** the engine emits a solved chain for a problem whose
  `expectedOutcome` is `refused`
- **THEN** the problem scores `wrong`

### Requirement: CI gate on the scoreboard

The harness SHALL exit non-zero if any problem scores `wrong`
(wrong-with-a-badge is the one unforgivable bug), and SHALL report the
`% ✓✓ / % ✓ / % refused / % wrong / % error` scoreboard on every run. The
Phase-1 completion bar is ≥90% at ✓ or better with zero `wrong`.

#### Scenario: One silently-wrong answer fails the build

- **WHEN** exactly one of N problems scores `wrong`
- **THEN** the harness exits 1 and CI fails

### Requirement: Corpus growth with integrity checks

The corpus SHALL grow to at least 60 problems in this change (launch target
200), all original statements authored in the style of OCW/Boas/Kreyszig,
validating against `EvalProblemSchema` with unique ids, every non-refusal
problem carrying a SymPy-checkable expected answer, and at least 10% refusal
controls.

#### Scenario: Corpus validation rejects malformed additions

- **WHEN** a problem is added with a duplicate id or a missing expected answer
- **THEN** the harness exits non-zero naming the offending problem
