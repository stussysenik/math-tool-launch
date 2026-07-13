"""The CAS checks themselves — imported by the worker process, never by the request thread.

Kept out of main.py so a spawned worker pays for SymPy only, not FastAPI.
Raises on parse failure; the caller in main.py fails closed on any exception.

One check per relation. A relation lives here only when SymPy can decide it;
anything undecidable stays out and fails closed upstream, because a badge we
cannot defend is worse than a refusal.
"""

from sympy import (
    Add,
    Eq,
    Expr,
    FiniteSet,
    Integral,
    Mul,
    diff,
    expand_complex,
    latex,
    simplify,
    solveset,
    sympify,
)
from sympy.sets.sets import Set


def _is_zero(difference: Expr) -> bool:
    """Decide `difference == 0`, normalising into the complex plane if we must.

    `simplify` is a *semi-decision* procedure: returning non-zero means "I could
    not show this is zero", NOT "this is nonzero". We collapse that into a
    "failed" verdict, so every expression simplify cannot crack is a true claim
    we call unverified — and the student gets a refusal for our weakness.

    That is not hypothetical. `simplify(exp(I*pi/6) - (sqrt(3)/2 + I/2))` is not
    0, because simplify will not take a complex exponential to rectangular form
    on its own. Euler's formula — and with it every "express e^{iθ} as a + bi"
    problem in the corpus — was being reported as unverifiable.

    So: try simplify (fast, and enough for most claims), and only when that fails
    to reach zero, re-normalise with expand_complex and try once more. The second
    stage is a rewriting, not a relaxation: it cannot make a nonzero difference
    vanish, so a false claim still fails. Cost is paid only on the slow path.
    """
    if simplify(difference) == 0:
        return True
    return bool(simplify(expand_complex(difference)) == 0)


def _indefinite_vars(*exprs: Expr) -> set[Expr]:
    """Integration variables of every *indefinite* integral appearing in the claim.

    A limit of `(x,)` is indefinite; `(x, a, b)` is definite and carries a value.
    """
    return {
        limit[0]
        for expr in exprs
        for integral in expr.atoms(Integral)
        for limit in integral.limits
        if len(limit) == 1
    }


def equivalent(lhs_src: str, rhs_src: str) -> bool:
    """The rewrite relation (`eq`/`equiv`) — with the meaning integral notation has.

    Both sides are evaluated with `.doit()` first. SymPy's *function* forms
    evaluate on sympify (`diff(...)`, `limit(...)`), but the *class* forms do
    not (`Integral`, `Limit`, `Sum`, `Derivative`) — they stay symbolic. Without
    doit, `Integral(x*exp(x), x) == exp(x)*(x - 1)` is reported as non-equivalent
    even though it is true, because subtracting an unevaluated Integral can never
    simplify to 0. That silently rejects every integral, limit, sum and series
    step regardless of correctness.

    Where an *indefinite* integral appears, equality is compared by differentiating
    both sides. This is not a leniency — it is what the notation means: `∫f dx = F`
    asserts exactly that `F' = f`, so F is fixed only up to an additive constant.
    Testing it as literal equality demands the student match SymPy's private choice
    of that constant (zero), which makes `∫2x dx = x² + C` — the answer a textbook
    prints — the one form guaranteed to fail. Correctness then rests on a prompt
    talking the model out of writing a constant it was right to write.

    Deciding this from the claim's *shape* rather than a label the model selects is
    the point: a relation the generator has to remember to pick is a relation it can
    forget. A wrong antiderivative still fails (its derivative is not the integrand),
    and a definite integral has a value, so it is compared exactly, as it should be.
    """
    # Shape is read *before* doit: evaluating an Integral away would erase the very
    # atom that tells us equality here means "up to an additive constant".
    lhs_raw, rhs_raw = sympify(lhs_src), sympify(rhs_src)
    variables = _indefinite_vars(lhs_raw, rhs_raw)
    lhs, rhs = lhs_raw.doit(), rhs_raw.doit()
    if len(variables) == 1:
        (var,) = variables
        # Add/Mul rather than `-`: sympy wraps its operators at runtime, so the
        # typechecker cannot see `Derivative.__sub__`. Same difference, typed.
        return _is_zero(Add(diff(lhs, var), Mul(-1, diff(rhs, var))))
    return _is_zero(lhs - rhs)


def has_solution_set(lhs_src: str, rhs_src: str) -> bool:
    """True iff the solution set of the equation `lhs` is exactly the set `rhs`.

    The relation "solve for x" actually needs. As an `eq` claim, the step `x = 2`
    asserts that the *expression* x equals the expression 2 — false for every x
    but 2 — so each correct solve-for-x step was rejected, the chain exhausted,
    and the engine refused a quadratic it could solve. The claim a solver is
    really making is about a set, so a set is what gets checked.

    Exact set equality: a missing root fails, a spurious root fails. The unknown
    is inferred as the equation's single free symbol; a parameterised equation
    (`a*x**2 + b*x + c = 0`) has no single unknown to infer, so it fails closed
    rather than guessing which symbol the student meant to solve for.
    """
    equation = sympify(lhs_src)
    if not isinstance(equation, Eq) or len(equation.free_symbols) != 1:
        return False
    (var,) = equation.free_symbols

    claimed = sympify(rhs_src)
    if isinstance(claimed, (set, frozenset, list, tuple)):
        claimed = FiniteSet(*claimed)  # accept "{2, 3}" as well as "FiniteSet(2, 3)"
    if not isinstance(claimed, Set):
        return False

    return bool(solveset(equation, var) == claimed)


def render(src: str) -> str:
    """LaTeX for a canonical expression — the display of the very thing we checked.

    The generator writes `latex` and `canonical` as two independent fields, so
    nothing stops it from putting SymPy source in the display slot. It does, on
    roughly one step a solve: `diff(x**2, x)\\,exp(3*x)` reached the page and
    rendered as itself. Worse than ugly — `latex` is what the student reads and
    `canonical` is what we prove, so an unchecked display slot is the one place
    a ✓ badge could sit over text nobody verified.

    Rendering the canonical is the repair, because the canonical is the string
    the CAS actually consumed. It is a fallback, not the default: `diff(...)` is
    a *function* form and evaluates on sympify, so rendering it returns the
    derivative rather than `d/dx(...)` — notation only the generator's own latex
    carries. So we keep good latex and derive only what we must.
    """
    return latex(sympify(src))


CHECKS = {
    "eq": equivalent,
    "equiv": equivalent,
    "solution-set": has_solution_set,
}


def check(relation: str, lhs_src: str, rhs_src: str) -> bool:
    """Dispatch a claim to its relation's check. Unknown relation → not verifiable."""
    decide = CHECKS.get(relation)
    return decide(lhs_src, rhs_src) if decide else False
