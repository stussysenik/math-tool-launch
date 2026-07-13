import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import type { Claim } from "@math/core-domain";
import type { Tier1Verdict, Tier2Verdict, Verifier } from "../src/ports";

/** A doGenerate result whose text is the JSON generateObject will parse. */
export const jsonResult = (object: unknown): LanguageModelV4GenerateResult => ({
  content: [{ type: "text", text: JSON.stringify(object) }],
  finishReason: { unified: "stop", raw: undefined },
  usage: {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
    raw: undefined,
  },
  warnings: [],
});

/** Model that replays scripted objects in order, then repeats the last one. */
export const scriptedModel = (objects: unknown[]): MockLanguageModelV4 => {
  let call = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => jsonResult(objects[Math.min(call++, objects.length - 1)]),
  });
};

/** Verifier that replays scripted verdict batches and records every call. */
export const scriptedVerifier = (
  batches: Tier1Verdict[][],
  renderAs: (canonical: string) => string = () => "",
): Verifier & { verifyCalls: Claim[][]; certifyCalls: Claim[][]; renderCalls: string[][] } => {
  let call = 0;
  const v = {
    verifyCalls: [] as Claim[][],
    certifyCalls: [] as Claim[][],
    renderCalls: [] as string[][],
    verify: async (claims: Claim[]) => {
      v.verifyCalls.push(claims);
      const batch = batches[Math.min(call++, batches.length - 1)] ?? [];
      return claims.map((_, i) => batch[i] ?? "failed");
    },
    certify: async (claims: Claim[]) => {
      v.certifyCalls.push(claims);
      return claims.map((): Tier2Verdict => "unavailable");
    },
    render: async (canonical: string[]) => {
      v.renderCalls.push(canonical);
      return canonical.map(renderAs);
    },
  };
  return v;
};

export const candidate = (rhsCanonical: string, isFinal = false) => ({
  claim: {
    lhs: { latex: "x^2 e^{3x}", canonical: "x**2*exp(3*x)" },
    rhs: { latex: rhsCanonical, canonical: rhsCanonical },
    relation: "eq" as const,
    context: [],
  },
  justification: { rule: "deriv.product_rule", cite: "Product rule" },
  prose: "Apply the product rule.",
  isFinal,
});

/** Classifier verdict. Empty `goal` = no goal known, so exhaustion cannot recover. */
export const computational = { category: "computational", goal: "" };
export const computationalGoal = (goal: string) => ({ category: "computational", goal });

/** A candidate that rewrites an explicit lhs — for chains where the lhs matters. */
export const stepCandidate = (lhs: string, rhs: string, isFinal = false) => ({
  claim: {
    lhs: { latex: lhs, canonical: lhs },
    rhs: { latex: rhs, canonical: rhs },
    relation: "eq" as const,
    context: [],
  },
  justification: { rule: "integ.by_parts", cite: "Integration by parts" },
  prose: "",
  isFinal,
});
