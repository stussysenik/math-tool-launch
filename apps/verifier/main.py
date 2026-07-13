"""Tier-1 verifier sidecar — SymPy equivalence checks over claim canonical forms.

Contract: docs/design/verifier-contract.mdx. Consumes ONLY `canonical` fields.
Tier 2 (/certify, Lean-backed) returns "unavailable" until lean/ lands.

Run:  uvicorn main:app --port 8100
"""

from fastapi import FastAPI
from pydantic import BaseModel
from sympy import simplify, sympify
from sympy.core.sympify import SympifyError

app = FastAPI(title="math-verifier", version="0.0.1")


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


def check(claim: Claim) -> str:
    if claim.relation not in ("eq", "equiv"):
        return "failed"  # only equational claims are Tier-1 checkable for now
    try:
        lhs = sympify(claim.lhs.canonical)
        rhs = sympify(claim.rhs.canonical)
    except (SympifyError, SyntaxError, TypeError):
        return "failed"  # Tier-0 failure surfaces as failed verdict
    try:
        return "passed" if simplify(lhs - rhs) == 0 else "failed"
    except Exception:
        return "failed"


@app.post("/verify")
def verify(req: VerifyRequest) -> dict:
    return {"verdicts": [check(c) for c in req.claims]}


@app.post("/certify")
def certify(req: VerifyRequest) -> dict:
    return {"verdicts": ["unavailable" for _ in req.claims]}
