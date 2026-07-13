import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { MockLanguageModelV4 } from "ai/test";
import { K, proposeCandidates } from "../src/generate";
import { candidate, jsonResult, scriptedModel } from "./helpers";

const proposal = {
  candidates: [candidate("A"), candidate("B"), candidate("C", true)],
};

describe("proposeCandidates", () => {
  it("returns k parsed candidates at temperature 0", async () => {
    const model = scriptedModel([proposal]);
    const got = await Effect.runPromise(
      proposeCandidates(model, "differentiate x^2 e^(3x)", [], []),
    );
    expect(got).toHaveLength(K);
    expect(got[2]!.isFinal).toBe(true);
    expect(model.doGenerateCalls[0]!.temperature).toBe(0);
  });

  it("feeds failed canonical forms back into the prompt", async () => {
    const model = scriptedModel([proposal]);
    await Effect.runPromise(proposeCandidates(model, "problem", [], ["BAD_FORM_1", "BAD_FORM_2"]));
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt);
    expect(prompt).toContain("BAD_FORM_1");
    expect(prompt).toContain("FAILED verification");
  });

  it("fails with a typed error on schema-garbage output, after bounded retries", async () => {
    let calls = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        calls++;
        return jsonResult({ nonsense: true });
      },
    });
    await expect(Effect.runPromise(proposeCandidates(model, "problem", [], []))).rejects.toThrow();
    expect(calls).toBe(3); // initial + 2 retries, then it stops
  });
});
