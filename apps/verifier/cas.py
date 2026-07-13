"""The CAS check itself — imported by the worker process, never by the request thread.

Kept out of main.py so a spawned worker pays for SymPy only, not FastAPI.
Raises on parse failure; the caller in main.py fails closed on any exception.
"""

from sympy import simplify, sympify


def equivalent(lhs_src: str, rhs_src: str) -> bool:
    """True iff `lhs - rhs` simplifies to 0. Runs inside a worker process.

    Both sides are evaluated with `.doit()` first. SymPy's *function* forms
    evaluate on sympify (`diff(...)`, `limit(...)`), but the *class* forms do
    not (`Integral`, `Limit`, `Sum`, `Derivative`) — they stay symbolic. Without
    doit, `Integral(x*exp(x), x) == exp(x)*(x - 1)` is reported as non-equivalent
    even though it is true, because subtracting an unevaluated Integral can never
    simplify to 0. That silently rejects every integral, limit, sum and series
    step regardless of correctness.

    doit is what makes an integration-by-parts step checkable at all: the claim
    `Integral(x*e^x) == x*e^x - Integral(e^x)` is only decidable once both sides
    are evaluated.
    """
    difference = sympify(lhs_src).doit() - sympify(rhs_src).doit()
    return bool(simplify(difference) == 0)
