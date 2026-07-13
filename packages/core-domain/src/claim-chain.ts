import { z } from "zod";

/**
 * The claim-chain contract — single source of truth shared by factory,
 * verifier, and UI. Mirrors docs/design/verifier-contract.mdx 1:1.
 *
 * A solution is not text. A solution is a chain of typed claims;
 * prose is annotation and is never load-bearing.
 */

/**
 * What a step asserts. A relation lives here only once SymPy can decide it
 * (`apps/verifier/cas.py`); anything else fails closed and is never rendered.
 *
 * - `eq` / `equiv` — a rewrite. Where an *indefinite* integral appears, equality
 *   is compared up to an additive constant, because that is what `∫f dx = F`
 *   means. The verifier reads that from the claim's shape, not from a label.
 * - `solution-set` — lhs is `Eq(...)` in one unknown, rhs is the `FiniteSet` of
 *   ALL its solutions. `x = 2` is not an `eq` claim: as expressions, x is not 2,
 *   so solving for x had no expressible claim at all and was always refused.
 * - `implies` / `approx` — no Tier-1 decision procedure; always fail the gate.
 */
export const RelationSchema = z.enum(["eq", "equiv", "solution-set", "implies", "approx"]);

/** Every expression carries a display form and a machine form. */
export const ExprSchema = z.object({
  /** KaTeX-renderable display form. */
  latex: z.string().min(1),
  /** SymPy-parseable canonical form — the ONLY form the verifier consumes. */
  canonical: z.string().min(1),
});

export const ClaimSchema = z.object({
  lhs: ExprSchema,
  rhs: ExprSchema,
  relation: RelationSchema,
  /** Assumptions in scope, e.g. "x > 0", "n : Nat". */
  context: z.array(z.string()).default([]),
});

export const JustificationSchema = z.object({
  /** Machine rule id, e.g. "deriv.product_rule". */
  rule: z.string().min(1),
  /** Human-facing definition/theorem citation shown to the student. */
  cite: z.string().min(1),
});

export const Tier1Schema = z.enum(["passed", "failed"]);
export const Tier2Schema = z.enum(["pending", "certified", "failed", "unavailable"]);

export const StepSchema = z.object({
  id: z.string().min(1),
  claim: ClaimSchema,
  justification: JustificationSchema,
  /** Annotation only. Never verified, never load-bearing. */
  prose: z.string(),
  verification: z.object({
    tier0Parsed: z.literal(true),
    /** RENDER GATE: a step may only be shown when tier1 === "passed". */
    tier1Cas: Tier1Schema,
    tier2Lean: Tier2Schema,
  }),
});

export const ClaimChainSchema = z
  .object({
    problemId: z.string().min(1),
    outcome: z.enum(["solved", "refused"]),
    /** Present iff outcome === "refused". */
    refusalReason: z.string().optional(),
    steps: z.array(StepSchema),
    finalAnswer: ExprSchema.optional(),
  })
  .refine((c) => (c.outcome === "solved" ? c.steps.length > 0 && !!c.finalAnswer : true), {
    message: "solved chains require steps and a finalAnswer",
  })
  .refine((c) => (c.outcome === "refused" ? !!c.refusalReason : true), {
    message: "refused chains require a refusalReason",
  });

export type Relation = z.infer<typeof RelationSchema>;
export type Expr = z.infer<typeof ExprSchema>;
export type Claim = z.infer<typeof ClaimSchema>;
export type Step = z.infer<typeof StepSchema>;
export type ClaimChain = z.infer<typeof ClaimChainSchema>;

/** The render gate, as a function the UI must route through. */
export const isRenderable = (step: Step): boolean => step.verification.tier1Cas === "passed";

/** Badge state for a step: the ladder as the user sees it. */
export type Badge = "lean-certified" | "cas-verified" | "hidden";
export const badgeOf = (step: Step): Badge => {
  if (!isRenderable(step)) return "hidden";
  return step.verification.tier2Lean === "certified" ? "lean-certified" : "cas-verified";
};
