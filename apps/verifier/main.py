"""Tier-1 verifier sidecar — SymPy equivalence checks over claim canonical forms.

Contract: docs/design/verifier-contract.mdx. Consumes ONLY `canonical` fields.
Tier 2 (/certify, Lean-backed) returns "unavailable" until lean/ lands.

Every check runs in a worker process under a 2s budget: `simplify` can hang or
blow the stack, and `signal.alarm` is useless off the main thread under uvicorn.
Timeout, parse error, or non-equivalence all settle to "failed" — a step is never
rendered unverified.

Run:  uvicorn main:app --port 8100
"""

from collections.abc import Callable
from concurrent.futures import BrokenExecutor, ProcessPoolExecutor, TimeoutError
from multiprocessing import get_context
from threading import Lock

from fastapi import FastAPI
from pydantic import BaseModel

import cas

app = FastAPI(title="math-verifier", version="0.1.0")

TIMEOUT_S = 2.0

# One worker, serialized: a timed-out worker must be killed, and killing a pool
# that other requests are using would take their claims down with it.
_pool: ProcessPoolExecutor | None = None
_lock = Lock()


class Expr(BaseModel):
    latex: str
    canonical: str


class Claim(BaseModel):
    lhs: Expr
    rhs: Expr
    relation: str  # eq | equiv | implies | approx
    context: list[str] = []


class VerifyRequest(BaseModel):
    claims: list[Claim]


class RenderRequest(BaseModel):
    canonical: list[str]


def _get_pool() -> ProcessPoolExecutor:
    global _pool
    if _pool is None:
        _pool = ProcessPoolExecutor(max_workers=1, mp_context=get_context("spawn"))
    return _pool


def _kill_pool() -> None:
    """Drop the pool. A timed-out worker is still burning CPU, so kill it outright."""
    global _pool
    dead, _pool = _pool, None
    if dead is None:
        return
    for proc in list(dead._processes.values()):  # noqa: SLF001 — no public kill API
        proc.kill()
    dead.shutdown(wait=False, cancel_futures=True)


def _run[T](fn: Callable[..., T], *args: str) -> T:
    """Run SymPy work in the worker under the timeout budget. Raises on timeout/parse failure."""
    with _lock:
        future = _get_pool().submit(fn, *args)
        try:
            return future.result(timeout=TIMEOUT_S)
        except (TimeoutError, BrokenExecutor):
            _kill_pool()  # hung or broken worker must not wedge the next request
            raise


def check(claim: Claim) -> str:
    """Verdict for one claim. Every path that is not a decided `True` fails closed."""
    if claim.relation not in cas.CHECKS:
        return "failed"  # `implies`/`approx` have no Tier-1 decision procedure yet
    try:
        return "passed" if _run(cas.check, claim.relation, claim.lhs.canonical, claim.rhs.canonical) else "failed"
    except Exception:
        return "failed"  # timeout, parse error, SymPy blowup — all fail closed


def render(canonical: str) -> str:
    """LaTeX for one canonical form. Empty string on any failure: the caller then
    keeps the latex it already had, so a bad render can never blank a step."""
    try:
        return _run(cas.render, canonical)
    except Exception:
        return ""


@app.post("/verify")
def verify(req: VerifyRequest) -> dict[str, list[str]]:
    return {"verdicts": [check(c) for c in req.claims]}


@app.post("/render")
def render_batch(req: RenderRequest) -> dict[str, list[str]]:
    """Canonical → LaTeX. Display repair for claims whose generator wrote SymPy
    source into the latex slot (see cas.render)."""
    return {"latex": [render(c) for c in req.canonical]}


@app.post("/certify")
def certify(req: VerifyRequest) -> dict[str, list[str]]:
    return {"verdicts": ["unavailable" for _ in req.claims]}
