"""The CAS check itself — imported by the worker process, never by the request thread.

Kept out of main.py so a spawned worker pays for SymPy only, not FastAPI.
Raises on parse failure; the caller in main.py fails closed on any exception.
"""

from sympy import simplify, sympify


def equivalent(lhs_src: str, rhs_src: str) -> bool:
    """True iff `lhs - rhs` simplifies to 0. Runs inside a worker process."""
    return bool(simplify(sympify(lhs_src) - sympify(rhs_src)) == 0)
