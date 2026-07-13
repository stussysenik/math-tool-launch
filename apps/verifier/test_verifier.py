"""Tier-1 verifier tests — the render gate is only as honest as these."""

from concurrent.futures import Future
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient

import main

client = TestClient(main.app)


def claim(lhs: str, rhs: str, relation: str = "eq") -> dict[str, Any]:
    return {
        "lhs": {"latex": lhs, "canonical": lhs},
        "rhs": {"latex": rhs, "canonical": rhs},
        "relation": relation,
        "context": [],
    }


def verdicts(*claims: dict[str, Any]) -> list[str]:
    res = client.post("/verify", json={"claims": list(claims)})
    assert res.status_code == 200
    return res.json()["verdicts"]


def test_equivalent_forms_pass_regardless_of_shape() -> None:
    assert verdicts(
        claim("exp(3*x)*(2*x + 3*x**2)", "2*x*exp(3*x) + 3*x**2*exp(3*x)")
    ) == ["passed"]


def test_non_equivalence_fails() -> None:
    assert verdicts(claim("x**2", "2*x")) == ["failed"]


def test_unevaluated_integral_is_evaluated_before_comparison() -> None:
    # Integral is a *class* form and stays symbolic through sympify, so without
    # .doit() this true claim was rejected — silently failing every integration
    # step in the corpus no matter how correct.
    assert verdicts(claim("Integral(x*exp(x), x)", "exp(x)*(x - 1)")) == ["passed"]


def test_integration_by_parts_step_is_checkable() -> None:
    # The intermediate step of by-parts: only decidable once both sides evaluate.
    assert verdicts(
        claim("Integral(x*exp(x), x)", "x*exp(x) - Integral(exp(x), x)")
    ) == ["passed"]


def test_doit_does_not_weaken_the_gate() -> None:
    # A *wrong* antiderivative must still fail — doit makes claims checkable,
    # it must not make them pass.
    assert verdicts(claim("Integral(x*exp(x), x)", "exp(x)*(x + 1)")) == ["failed"]


def test_parse_garbage_fails() -> None:
    assert verdicts(claim("))(", "x")) == ["failed"]


def test_unsupported_relation_fails() -> None:
    assert verdicts(claim("x", "x", relation="implies")) == ["failed"]


def test_eulers_formula_is_decidable() -> None:
    # simplify alone will not take a complex exponential to rectangular form, so
    # every "express e^{iθ} as a + bi" step was reported unverifiable and refused
    # — the CAS's weakness charged to the student's step.
    assert verdicts(
        claim("exp(I*pi/6)", "sqrt(3)/2 + I/2"),
        claim("exp(I*pi/3)", "1/2 + sqrt(3)*I/2"),
        claim("exp(I*x)", "cos(x) + I*sin(x)"),
    ) == ["passed", "passed", "passed"]


def test_complex_normalisation_does_not_weaken_the_gate() -> None:
    # expand_complex is a rewriting, not a relaxation: a wrong rectangular form
    # (swapped parts, flipped sign) must still fail.
    assert verdicts(
        claim("exp(I*pi/6)", "1/2 + sqrt(3)*I/2"),
        claim("exp(I*pi/6)", "sqrt(3)/2 - I/2"),
        claim("exp(I*x)", "cos(x) - I*sin(x)"),
    ) == ["failed", "failed", "failed"]


def test_indefinite_integral_tolerates_the_constant_of_integration() -> None:
    # "+ C" is what a correct answer looks like, and under literal equality it was
    # the one form guaranteed to fail — the student had to match SymPy's private
    # choice of constant. No relation label required: the Integral says so itself.
    assert verdicts(
        claim("Integral(2*x, x)", "x**2 + C"),
        claim("Integral(2*x, x)", "x**2"),
        claim("Integral(2*x, x)", "x**2 + 7"),
        claim("Integral(x*exp(x), x)", "exp(x)*(x - 1) + C"),
    ) == ["passed", "passed", "passed", "passed"]


def test_up_to_a_constant_still_rejects_a_wrong_antiderivative() -> None:
    # Permissive about the constant, not about the function.
    assert verdicts(
        claim("Integral(2*x, x)", "x**3 + C"),
        claim("Integral(x*exp(x), x)", "exp(x)*(x + 1)"),
    ) == ["failed", "failed"]


def test_definite_integral_is_compared_exactly() -> None:
    # A definite integral has a *value*. Comparing it up to a constant would badge
    # "∫₀¹2x dx = 1 + C" — and any other number — as verified.
    assert verdicts(
        claim("Integral(2*x, (x, 0, 1))", "1"),
        claim("Integral(2*x, (x, 0, 1))", "1 + C"),
        claim("Integral(2*x, (x, 0, 1))", "2"),
    ) == ["passed", "failed", "failed"]


def test_a_constant_still_matters_where_no_integral_is_claimed() -> None:
    # The up-to-a-constant rule is scoped to the notation that means it. Nothing
    # else may drift by a constant.
    assert verdicts(claim("x**2", "x**2 + 5"), claim("diff(x**2, x)", "2*x + 1")) == [
        "failed",
        "failed",
    ]


def test_solution_set_verifies_solving_for_x() -> None:
    # The step the engine refused a quadratic over.
    assert verdicts(
        claim("Eq(x**2 - 5*x + 6, 0)", "FiniteSet(2, 3)", relation="solution-set"),
        claim("Eq(x**2 - 5*x + 6, 0)", "{3, 2}", relation="solution-set"),
        claim("Eq(x**2 + 1, 0)", "FiniteSet(-I, I)", relation="solution-set"),
    ) == ["passed", "passed", "passed"]


def test_solution_set_rejects_missing_and_spurious_roots() -> None:
    assert verdicts(
        claim("Eq(x**2 - 5*x + 6, 0)", "FiniteSet(2)", relation="solution-set"),
        claim("Eq(x**2 - 5*x + 6, 0)", "FiniteSet(2, 3, 4)", relation="solution-set"),
        claim("Eq(x**2 - 5*x + 6, 0)", "FiniteSet(1, 6)", relation="solution-set"),
    ) == ["failed", "failed", "failed"]


def test_solution_set_fails_closed_without_a_single_unknown() -> None:
    # No lone free symbol to solve for, and a non-equation lhs: guessing the
    # student's intended unknown is not a thing a verifier may do.
    assert verdicts(
        claim("Eq(a*x**2 + b*x + c, 0)", "FiniteSet(2, 3)", relation="solution-set"),
        claim("x**2 - 5*x + 6", "FiniteSet(2, 3)", relation="solution-set"),
        claim("Eq(x**2 - 5*x + 6, 0)", "2", relation="solution-set"),
    ) == ["failed", "failed", "failed"]


def test_timeout_fails_and_pool_recovers() -> None:
    """A future that never settles is a hang, deterministically."""

    class HungPool:
        def submit(self, *_args: object) -> Future[bool]:
            return Future()  # never resolved

    with patch.object(main, "_get_pool", HungPool), patch.object(main, "TIMEOUT_S", 0.05):
        assert verdicts(claim("x", "x")) == ["failed"]

    # the killed pool must not wedge the next request
    assert verdicts(claim("x", "x")) == ["passed"]


def test_batch_alignment() -> None:
    assert verdicts(
        claim("x + x", "2*x"),
        claim("x**2", "2*x"),
        claim("sin(x)**2 + cos(x)**2", "1"),
        claim("))(", "x"),
    ) == ["passed", "failed", "passed", "failed"]


def test_certify_is_unavailable() -> None:
    res = client.post("/certify", json={"claims": [claim("x", "x"), claim("y", "y")]})
    assert res.status_code == 200
    assert res.json()["verdicts"] == ["unavailable", "unavailable"]


def latexes(*canonical: str) -> list[str]:
    res = client.post("/render", json={"canonical": list(canonical)})
    assert res.status_code == 200
    return res.json()["latex"]


def test_render_returns_latex_for_the_canonical_that_was_checked() -> None:
    # the display repair for a generator that writes SymPy source into `latex`
    assert latexes("exp(3*x)*x*(3*x+2)") == [r"x \left(3 x + 2\right) e^{3 x}"]
    assert latexes("Integral(x*exp(2*x), x)") == [r"\int x e^{2 x}\, dx"]
    assert latexes("Eq(x**2 - 5*x + 6, 0)") == ["x^{2} - 5 x + 6 = 0"]
    assert latexes("FiniteSet(2, 3)") == [r"\left\{2, 3\right\}"]


def test_render_fails_soft_and_stays_aligned() -> None:
    # "" lets the caller keep the latex it had: a bad render must never blank a
    # verified step. Alignment holds so the caller can trust positions.
    assert latexes("))(", "2*x") == ["", "2 x"]
