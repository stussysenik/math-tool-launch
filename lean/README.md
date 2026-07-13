# Lean 4 / Mathlib toolchain (Tier 2)

Deliberately deferred — Mathlib + cache is a multi-GB toolchain that belongs on
the verifier host, not in this scaffold step. Until it lands, `/certify` returns
`"unavailable"` and the UI shows ✓ (CAS) badges only — honest by design.

Setup when it lands (Phase 1, week 3–4):

```bash
curl -sSf https://elan.lean-lang.org/elan-init.sh | sh
lake init verifier math   # lakefile with mathlib dependency, pinned toolchain
lake exe cache get        # fetch Mathlib build cache
```

Tactic recipes to implement first (the ✓ → ✓✓ ratchet, ADR-0003):
`norm_num` (arithmetic) → `ring`/`field_simp` (algebraic identities) →
`Mathlib deriv` lemmas (differentiation) → `Polynomial`/`Matrix` `decide`-able
claims (linear algebra).
