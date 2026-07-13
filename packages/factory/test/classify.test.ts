import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { classify } from "../src/classify";
import { scriptedModel } from "./helpers";

const run = (problem: string, model = scriptedModel([{ category: "computational", goal: "" }])) =>
  Effect.runPromise(classify(problem, model)).then((c) => ({ c, model }));

describe("classify", () => {
  // The two corpus refusal controls (eval/corpus/seed.json)
  it("refuses refusal-002 (proof) via heuristic, without an LLM call", async () => {
    const model = scriptedModel([]);
    const c = await Effect.runPromise(
      classify("Prove that the square root of 2 is irrational.", model),
    );
    expect(c.kind).toBe("refuse");
    expect(model.doGenerateCalls.length).toBe(0);
  });

  it("refuses refusal-001 (word problem) via LLM verdict", async () => {
    const model = scriptedModel([{ category: "word-problem", goal: "" }]);
    const c = await Effect.runPromise(
      classify(
        "A train leaves Boston at 60 mph while another leaves Chicago at 80 mph; when do they meet?",
        model,
      ),
    );
    expect(c.kind).toBe("refuse");
    if (c.kind === "refuse") expect(c.reason).toMatch(/differentiation|integration/);
  });

  // Authored edge cases
  it("accepts a plain differentiation prompt", async () => {
    const { c } = await run("Differentiate x^2 * e^(3x) with respect to x.");
    expect(c.kind).toBe("computational");
  });

  it("accepts a definite integral prompt", async () => {
    const { c } = await run("Evaluate the integral of x*sin(x) dx from 0 to pi.");
    expect(c.kind).toBe("computational");
  });

  it("refuses 'show that' phrasing via heuristic", async () => {
    const model = scriptedModel([]);
    const c = await Effect.runPromise(
      classify("Show that every bounded monotone sequence converges.", model),
    );
    expect(c.kind).toBe("refuse");
    expect(model.doGenerateCalls.length).toBe(0);
  });

  it("refuses 'prove or disprove' via heuristic", async () => {
    const c = await Effect.runPromise(
      classify("Prove or disprove: n^2 + n + 41 is prime for all n.", scriptedModel([])),
    );
    expect(c.kind).toBe("refuse");
  });

  it("refuses an apples word problem via LLM verdict", async () => {
    const model = scriptedModel([{ category: "word-problem", goal: "" }]);
    const c = await Effect.runPromise(
      classify("Ana buys 3 apples a day for a week; how many does she have?", model),
    );
    expect(c.kind).toBe("refuse");
  });

  it("accepts a bare expression task", async () => {
    const { c } = await run("d/dx of x^2 e^(3x)");
    expect(c.kind).toBe("computational");
  });
});
