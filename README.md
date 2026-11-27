# math-tool-launch

Math answers whose every step is CAS-checked before the UI renders it.

**Reviewed 2026-11-27** · 2026-07-13 → 2026-07-14 · 16 commits

- **What it is** — Next.js product surface plus a Python FastAPI verifier using SymPy and a deferred Lean sidecar
- **Focus** — Streamed explanations that quietly assert false equations
- **Learning outcome** — Read a worked solution confident each printed step already passed a symbolic check
- **Innovation** — A claim-chain contract sits between generation and render; steps that fail verification are withheld, not softened
- **Build** — one-day build, 16 commits

## Screenshots / evidence

No captured visual surface — the only PNGs in the tree are SymPy dependency test fixtures

## Run

```bash
pnpm check
pnpm eval
```

## Details

The done bar is ≥90% of the eval corpus at CAS-verified or better, with zero silently wrong answers. Set `ENGINE_URL` to score a live engine.
