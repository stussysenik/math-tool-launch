# Verified Math Engine (working title)

**It doesn't guess.** A math engine where every streamed step is CAS-checked
before render, Lean-certified where mathematics allows, and honest where it
can't verify. Phase 2 wraps a skill-DAG + FSRS memory loop around it.

## Read first

1. `docs/adr/0001-product-thesis.mdx` — what this is and why (attempt 7; the
   graveyard is documented)
2. `docs/adr/0002` (stack/platform) · `docs/adr/0003` (verification ladder,
   domain contract, eval bar)
3. `docs/design/verifier-contract.mdx` — the claim-chain JSON contract,
   mirrored by `packages/core-domain`
4. `openspec/changes/add-phase1-verified-engine/` — the active implementation
   spec (proposal, design, capability deltas, ordered tasks)

## Layout

```
apps/web            Next.js App Router product surface
apps/verifier       Python FastAPI: SymPy Tier-1, Lean Tier-2 sidecar
packages/core-domain  Claim-chain Zod contract (tested)
eval/               Corpus + harness — the project's real progress bar
lean/               Lean 4 / Mathlib toolchain (deferred; see its README)
docs/               ADRs + design docs (MDX)
openspec/           Change proposals and specs
```

## Commands

```bash
pnpm check   # oxlint + typecheck + tests
pnpm eval    # validate corpus; with ENGINE_URL set, score the engine
```

The Phase-1 done bar: ≥90% of the eval corpus at ✓ CAS-verified or better,
**zero silently-wrong answers**.
