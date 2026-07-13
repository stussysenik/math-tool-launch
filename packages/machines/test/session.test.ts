import { describe, expect, it } from "vitest";
import type { ClaimChain, Step } from "@math/core-domain";
import { createActor } from "xstate";
import { sessionMachine } from "../src/session";

const step = (id: string): Step => ({
  id,
  claim: {
    lhs: { latex: "x", canonical: "x" },
    rhs: { latex: "2x", canonical: "2*x" },
    relation: "eq",
    context: [],
  },
  justification: { rule: "algebra.simplify", cite: "Simplification" },
  prose: "",
  verification: { tier0Parsed: true, tier1Cas: "passed", tier2Lean: "pending" },
});

const solvedChain: ClaimChain = {
  problemId: "p-1",
  outcome: "solved",
  steps: [step("s1")],
  finalAnswer: { latex: "2x", canonical: "2*x" },
};

const refusedChain: ClaimChain = {
  problemId: "p-1",
  outcome: "refused",
  refusalReason: "word problem",
  steps: [],
};

const start = () => {
  const actor = createActor(sessionMachine);
  actor.start();
  return actor;
};

describe("walkthrough session machine", () => {
  it("happy path: idle → classifying → streaming → solved", () => {
    const actor = start();
    actor.send({ type: "SUBMIT", problem: "differentiate x^2" });
    expect(actor.getSnapshot().value).toBe("classifying");

    actor.send({ type: "STEP", step: step("s1") });
    expect(actor.getSnapshot().value).toBe("streaming");

    actor.send({ type: "BADGE", stepId: "s1", tier2Lean: "unavailable" });
    actor.send({ type: "FINAL", chain: solvedChain });

    const snap = actor.getSnapshot();
    expect(snap.value).toBe("solved");
    expect(snap.context.steps).toHaveLength(1);
    expect(snap.context.badges["s1"]).toBe("unavailable");
  });

  it("refusal before any step lands in refused with the reason", () => {
    const actor = start();
    actor.send({ type: "SUBMIT", problem: "prove sqrt 2 irrational" });
    actor.send({ type: "REFUSAL", chain: refusedChain });

    const snap = actor.getSnapshot();
    expect(snap.value).toBe("refused");
    expect(snap.context.refusalReason).toBe("word problem");
    expect(snap.context.steps).toHaveLength(0);
  });

  it("stream failure mid-chain lands in failed; RETRY restarts clean", () => {
    const actor = start();
    actor.send({ type: "SUBMIT", problem: "integrate sin x" });
    actor.send({ type: "STEP", step: step("s1") });
    actor.send({ type: "STREAM_ERROR", message: "connection dropped" });

    let snap = actor.getSnapshot();
    expect(snap.value).toBe("failed");
    expect(snap.context.error).toBe("connection dropped");

    actor.send({ type: "RETRY" });
    snap = actor.getSnapshot();
    expect(snap.value).toBe("classifying");
    // no partial-chain corruption: prior steps are gone, problem is kept
    expect(snap.context.steps).toHaveLength(0);
    expect(snap.context.problem).toBe("integrate sin x");
  });

  it("impossible states are unrepresentable: STEP is ignored in refused", () => {
    const actor = start();
    actor.send({ type: "SUBMIT", problem: "p" });
    actor.send({ type: "REFUSAL", chain: refusedChain });
    actor.send({ type: "STEP", step: step("s9") });

    const snap = actor.getSnapshot();
    expect(snap.value).toBe("refused");
    expect(snap.context.steps).toHaveLength(0);
  });

  it("RESET from any terminal state returns to idle with clean context", () => {
    const actor = start();
    actor.send({ type: "SUBMIT", problem: "p" });
    actor.send({ type: "STEP", step: step("s1") });
    actor.send({ type: "FINAL", chain: solvedChain });
    actor.send({ type: "RESET" });

    const snap = actor.getSnapshot();
    expect(snap.value).toBe("idle");
  });
});
