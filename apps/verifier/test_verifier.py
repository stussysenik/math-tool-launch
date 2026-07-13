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
