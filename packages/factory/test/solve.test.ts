import { describe, expect, it } from "vitest";
import { ClaimChainSchema } from "@math/core-domain";
import type { FactoryEvent } from "../src/events";
import { MAX_ROUNDS, solve } from "../src/solve";
import { MockLanguageModelV4 } from "ai/test";
import {
  candidate,
  computational,
  computationalGoal,
  jsonResult,
  scriptedModel,
  scriptedVerifier,
  stepCandidate,
} from "./helpers";

const collect = async (iter: AsyncIterable<FactoryEvent>) => {
  const events: FactoryEvent[] = [];
  // oxlint-disable-next-line no-await-in-loop -- consuming a stream in order
  for await (const e of iter) events.push(e);
  return events;
};

describe("solve — verifier-guided rejection sampling", () => {
  it("emits only the passing candidate; the hallucinated one never surfaces", async () => {
    const good = "2*x*exp(3*x) + 3*x**2*exp(3*x)";
    const model = scriptedModel([
      computational,
      { candidates: [candidate("HALLUCINATED_FORM"), candidate(good, true)] },
    ]);
    const verifier = scriptedVerifier([["failed", "passed"]]);

    const events = await collect(solve("differentiate x^2 e^(3x)", { model, verifier }));

    const kinds = events.map((e) => e.type);
    expect(kinds).toEqual(["step", "badge", "final"]);
    expect(JSON.stringify(events)).not.toContain("HALLUCINATED_FORM");
    const final = events.at(-1)!;
    if (final.type !== "final") throw new Error("expected final");
    expect(final.chain.finalAnswer?.canonical).toBe(good);
    // one batch verify call for the k candidates, not one per candidate
    expect(verifier.verifyCalls).toHaveLength(1);
    expect(verifier.verifyCalls[0]).toHaveLength(2);
  });

  it("reassembled chain validates against ClaimChainSchema", async () => {
    const model = scriptedModel([
      computational,
      { candidates: [candidate("x*2", false)] },
      { candidates: [candidate("2*x", true)] },
    ]);
    const verifier = scriptedVerifier([["passed"], ["passed"]]);

    const events = await collect(solve("simplify", { model, verifier }));
    const final = events.at(-1)!;
    if (final.type !== "final") throw new Error("expected final");

    // reassemble from the stream exactly as a client would
    const steps = events.flatMap((e) => (e.type === "step" ? [e.step] : []));
    const reassembled = ClaimChainSchema.safeParse({ ...final.chain, steps });
    expect(reassembled.success).toBe(true);
    expect(steps).toHaveLength(2);
  });

  it("exhaustion after MAX_ROUNDS all-failed rounds becomes an honest refusal", async () => {
    const model = scriptedModel([
      computational,
      { candidates: [candidate("W1"), candidate("W2")] },
    ]);
    const verifier = scriptedVerifier([["failed", "failed"]]);

    const events = await collect(solve("differentiate something cursed", { model, verifier }));

    expect(events).toHaveLength(1);
    const only = events[0]!;
    if (only.type !== "refusal") throw new Error("expected refusal");
    expect(only.chain.outcome).toBe("refused");
    expect(only.chain.refusalReason).toMatch(/verified/i);
    expect(ClaimChainSchema.safeParse(only.chain).success).toBe(true);
    expect(verifier.verifyCalls).toHaveLength(MAX_ROUNDS);
  });

  it("refuses word problems before any generation or verification", async () => {
    const model = scriptedModel([{ category: "word-problem", goal: "" }]);
    const verifier = scriptedVerifier([]);

    const events = await collect(solve("A train leaves Boston...", { model, verifier }));

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe("refusal");
    expect(model.doGenerateCalls).toHaveLength(1); // classify only
    expect(verifier.verifyCalls).toHaveLength(0);
  });

  it("blames the generator, not the verifier, when generation is down", async () => {
    // Regression: a generator outage used to surface as "every candidate step
    // failed machine verification" — the engine claiming the CAS rejected work
    // the CAS never saw. Refusing honestly means naming the right cause.
    let call = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        if (call++ === 0) return jsonResult(computational);
        throw new Error("upstream 503");
      },
    });
    const verifier = scriptedVerifier([["passed"]]);

    const events = await collect(solve("differentiate x^2 e^(3x)", { model, verifier }));

    expect(events).toHaveLength(1);
    const refusal = events[0]!;
    if (refusal.type !== "refusal") throw new Error("expected refusal");
    expect(refusal.chain.refusalReason).toContain("could not generate a next step");
    expect(refusal.chain.refusalReason).not.toContain("failed machine verification");
    // the CAS was never consulted, so nothing may be attributed to it
    expect(verifier.verifyCalls).toHaveLength(0);
  });

  it("recovers a finished chain the model forgot to mark final", async () => {
    // Live failure: six verified steps ending in the correct antiderivative, and
    // the engine refused — the model never set isFinal, so the loop kept asking
    // for steps that did not exist, exhausted, and binned a complete solution.
    const goal = "Integral(x*exp(2*x), x)";
    const answer = "x*exp(2*x)/2 - exp(2*x)/4";
    const model = scriptedModel([
      computationalGoal(goal),
      { candidates: [stepCandidate(goal, answer)] }, // isFinal never set
    ]);
    // edge 1 passes; the next edge fails all MAX_ROUNDS (nothing left to prove);
    // the final batch is the goal check, which matches step 1's lhs.
    const verifier = scriptedVerifier([["passed"], ["failed"], ["failed"], ["failed"], ["passed"]]);

    const events = await collect(solve("Integrate x*e^(2x)", { model, verifier }));

    const final = events.at(-1)!;
    if (final.type !== "final") throw new Error(`expected final, got ${final.type}`);
    expect(final.chain.outcome).toBe("solved");
    expect(final.chain.finalAnswer?.canonical).toBe(answer);
    // the goal was CAS-checked against the step's lhs, not string-matched
    expect(verifier.verifyCalls.at(-1)![0]!.lhs.canonical).toBe(goal);
  });

  it("refuses rather than hand back a sub-result it never proved was the answer", async () => {
    // The dangerous half. The chain resolves a *sub*-integral — closed-form rhs,
    // but its lhs is not the goal. Recovering it would answer "∫x·e^(2x) dx" with
    // "e^(2x)/2": confidently, verifiably, wrong. It must refuse instead.
    const goal = "Integral(x*exp(2*x), x)";
    const model = scriptedModel([
      computationalGoal(goal),
      { candidates: [stepCandidate("Integral(exp(2*x), x)", "exp(2*x)/2")] },
    ]);
    const verifier = scriptedVerifier([
      ["passed"],
      ["failed"],
      ["failed"],
      ["failed"],
      ["failed"], // goal check: the sub-integral's lhs is NOT the goal
    ]);

    const events = await collect(solve("Integrate x*e^(2x)", { model, verifier }));

    const last = events.at(-1)!;
    if (last.type !== "refusal") throw new Error(`expected refusal, got ${last.type}`);
    expect(JSON.stringify(events)).not.toContain('"finalAnswer"');
  });

  it("carries a non-eq relation through to the verifier and the final chain", async () => {
    // The verifier dispatches its decision procedure on `relation`, and the
    // verdict cache keys on it. If the pipeline flattens a solution-set step
    // back to `eq` anywhere in between, a correct solve-for-x is checked as
    // "the expression x equals the expression 2" and refused — the bug that
    // made the engine refuse x^2 - 5x + 6 = 0.
    const model = scriptedModel([
      computational,
      {
        candidates: [
          {
            claim: {
              lhs: { latex: "x^2 - 5x + 6 = 0", canonical: "Eq(x**2 - 5*x + 6, 0)" },
              rhs: { latex: "\\{2, 3\\}", canonical: "FiniteSet(2, 3)" },
              relation: "solution-set",
              context: [],
            },
            justification: { rule: "poly.factor_roots", cite: "Zero-product property" },
            prose: "Factor and read off the roots.",
            isFinal: true,
          },
        ],
      },
    ]);
    const verifier = scriptedVerifier([["passed"]]);

    const events = await collect(solve("Solve x^2 - 5x + 6 = 0", { model, verifier }));

    expect(verifier.verifyCalls[0]![0]!.relation).toBe("solution-set");
    const final = events.at(-1)!;
    if (final.type !== "final") throw new Error("expected final");
    expect(final.chain.outcome).toBe("solved");
    expect(final.chain.steps[0]!.claim.relation).toBe("solution-set");
    expect(ClaimChainSchema.safeParse(final.chain).success).toBe(true);
  });

  it("badge event settles at unavailable while /certify is honest-unavailable", async () => {
    const model = scriptedModel([computational, { candidates: [candidate("2*x", true)] }]);
    const events = await collect(solve("x", { model, verifier: scriptedVerifier([["passed"]]) }));
    const badge = events.find((e) => e.type === "badge");
    if (badge?.type !== "badge") throw new Error("expected badge");
    expect(badge.tier2Lean).toBe("unavailable");
    const final = events.at(-1)!;
    if (final.type !== "final") throw new Error("expected final");
    expect(final.chain.steps[0]!.verification.tier2Lean).toBe("unavailable");
  });

  // Found by the live browser run (6.2): the generator wrote SymPy source into
  // `latex`, which is the field the student reads and the one field nothing
  // checked. A ✓ badge may never sit over unverified text.
  it("no step, and no final answer, escapes with SymPy source in its display", async () => {
    const model = scriptedModel([
      computational,
      { candidates: [candidate("2*x*exp(3*x) + 3*x**2*exp(3*x)", true)] },
    ]);
    // the helper's candidate() copies canonical into latex — exactly the defect
    const verifier = scriptedVerifier([["passed"]], (c) => `RENDERED(${c})`);

    const events = await collect(solve("differentiate x^2 e^(3x)", { model, verifier }));

    const step = events.find((e) => e.type === "step");
    if (step?.type !== "step") throw new Error("expected step");
    expect(step.step.claim.rhs.latex).toBe("RENDERED(2*x*exp(3*x) + 3*x**2*exp(3*x))");

    const final = events.at(-1)!;
    if (final.type !== "final") throw new Error("expected final");
    expect(final.chain.finalAnswer?.latex).toBe("RENDERED(2*x*exp(3*x) + 3*x**2*exp(3*x))");
    // the proof is untouched — only the display was repaired
    expect(final.chain.finalAnswer?.canonical).toBe("2*x*exp(3*x) + 3*x**2*exp(3*x)");
  });
});
