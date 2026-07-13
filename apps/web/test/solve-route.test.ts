import { describe, expect, it, vi } from "vitest";
import { ClaimChainSchema, type Step } from "@math/core-domain";
import { type FactoryEvent, parseSSE } from "@math/factory";

const step: Step = {
  id: "p-test-s1",
  claim: {
    lhs: { latex: "x^2 e^{3x}", canonical: "x**2*exp(3*x)" },
    rhs: { latex: "2xe^{3x} + 3x^2e^{3x}", canonical: "2*x*exp(3*x) + 3*x**2*exp(3*x)" },
    relation: "eq",
    context: [],
  },
  justification: { rule: "deriv.product_rule", cite: "Product rule" },
  prose: "Differentiate using the product rule.",
  verification: { tier0Parsed: true, tier1Cas: "passed", tier2Lean: "unavailable" },
};

const fixtureEvents: FactoryEvent[] = [
  { type: "step", step },
  { type: "badge", stepId: step.id, tier2Lean: "unavailable" },
  {
    type: "final",
    chain: {
      problemId: "p-test",
      outcome: "solved",
      steps: [step],
      finalAnswer: step.claim.rhs,
    },
  },
];

vi.mock("../lib/solve-deps", () => ({ makeSolveDeps: () => ({}) }));
vi.mock("@math/factory", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@math/factory")>();
  return {
    ...mod,
    solve: async function* () {
      yield* fixtureEvents;
    },
  };
});

const { POST } = await import("../app/api/solve/route");

const post = (body: unknown) =>
  POST(
    new Request("http://test/api/solve", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

describe("POST /api/solve", () => {
  it("streams SSE whose reassembly passes ClaimChainSchema", async () => {
    const res = await post({ problem: "differentiate x^2 e^(3x)" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");

    const events = parseSSE(await res.text());
    expect(events.map((e) => e.type)).toEqual(["step", "badge", "final"]);

    const final = events.at(-1)!;
    if (final.type !== "final") throw new Error("expected final");
    const steps = events.flatMap((e) => (e.type === "step" ? [e.step] : []));
    expect(ClaimChainSchema.safeParse({ ...final.chain, steps }).success).toBe(true);
  });

  it("rejects malformed bodies with 400", async () => {
    expect((await post({})).status).toBe(400);
    expect((await post({ problem: "" })).status).toBe(400);
  });
});
