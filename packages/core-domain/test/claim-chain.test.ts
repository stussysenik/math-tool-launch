import { describe, expect, it } from "vitest";
import { ClaimChainSchema, badgeOf, isRenderable, type Step } from "../src/claim-chain";

const step = (tier1: "passed" | "failed", tier2: Step["verification"]["tier2Lean"]): Step => ({
  id: "s1",
  claim: {
    lhs: { latex: "\\frac{d}{dx} x^2", canonical: "diff(x**2, x)" },
    rhs: { latex: "2x", canonical: "2*x" },
    relation: "eq",
    context: [],
  },
  justification: { rule: "deriv.power_rule", cite: "Power rule" },
  prose: "Differentiate using the power rule.",
  verification: { tier0Parsed: true, tier1Cas: tier1, tier2Lean: tier2 },
});

describe("ClaimChainSchema", () => {
  it("accepts a solved chain with steps and a final answer", () => {
    const chain = {
      problemId: "diff-001",
      outcome: "solved",
      steps: [step("passed", "certified")],
      finalAnswer: { latex: "2x", canonical: "2*x" },
    };
    expect(ClaimChainSchema.safeParse(chain).success).toBe(true);
  });

  it("rejects a solved chain without steps", () => {
    const chain = { problemId: "p", outcome: "solved", steps: [] };
    expect(ClaimChainSchema.safeParse(chain).success).toBe(false);
  });

  it("rejects a refusal without a reason", () => {
    const chain = { problemId: "p", outcome: "refused", steps: [] };
    expect(ClaimChainSchema.safeParse(chain).success).toBe(false);
  });

  it("accepts an honest refusal", () => {
    const chain = {
      problemId: "word-001",
      outcome: "refused",
      refusalReason: "Word problems cannot be formally verified yet.",
      steps: [],
    };
    expect(ClaimChainSchema.safeParse(chain).success).toBe(true);
  });
});

describe("render gate and badges", () => {
  it("never renders a CAS-failed step", () => {
    expect(isRenderable(step("failed", "unavailable"))).toBe(false);
    expect(badgeOf(step("failed", "unavailable"))).toBe("hidden");
  });

  it("badges the ladder correctly", () => {
    expect(badgeOf(step("passed", "pending"))).toBe("cas-verified");
    expect(badgeOf(step("passed", "certified"))).toBe("lean-certified");
  });
});
