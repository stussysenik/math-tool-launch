import { describe, expect, it } from "vitest";
import { ClaimChainSchema } from "@math/core-domain";
import type { FactoryEvent } from "../src/events";
import { MAX_ROUNDS, solve } from "../src/solve";
import { MockLanguageModelV4 } from "ai/test";
import { candidate, computational, jsonResult, scriptedModel, scriptedVerifier } from "./helpers";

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
    const model = scriptedModel([{ category: "word-problem" }]);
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
});
