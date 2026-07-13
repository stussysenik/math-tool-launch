import { generateObject, type LanguageModel } from "ai";
import { Effect } from "effect";
import type { Step } from "@math/core-domain";
import { z } from "zod";
import { GenError } from "./errors";

/**
 * What the model proposes per candidate — StepSchema minus the verification
 * block (verification is the oracle's to write, never the model's) plus the
 * chain-termination flag.
 */
const CandidateSchema = z.object({
  claim: z.object({
    lhs: z.object({ latex: z.string().min(1), canonical: z.string().min(1) }),
    rhs: z.object({ latex: z.string().min(1), canonical: z.string().min(1) }),
    relation: z.enum(["eq", "equiv"]),
    context: z.array(z.string()),
  }),
  justification: z.object({ rule: z.string().min(1), cite: z.string().min(1) }),
  prose: z.string(),
  isFinal: z.boolean(),
});
export type Candidate = z.infer<typeof CandidateSchema>;

const ProposalSchema = z.object({
  candidates: z.array(CandidateSchema).min(1).max(3),
});

const SYSTEM = `You produce ONE next step of a verified mathematical solution, as 3 candidate variants.

Rules:
- "canonical" fields MUST be valid SymPy expressions (e.g. "2*x*exp(3*x)", never LaTeX).
- Each claim relates the previous expression (lhs) to its transformed form (rhs); the relation must be checkable by symbolic equivalence.
- Keep steps small: one rule application per step.
- "justification.rule" is a machine id like "deriv.product_rule"; "cite" is the human-facing theorem/definition name.
- Set "isFinal": true only when rhs is the fully simplified final answer.
- The 3 candidates should be genuinely different framings of the next step, not copies.`;

export const K = 3;

const promptFor = (problem: string, chain: Step[], failedCanonicals: string[]): string => {
  const history =
    chain.length === 0
      ? "(no steps yet — start from the problem statement)"
      : chain
          .map(
            (s, i) =>
              `${i + 1}. ${s.claim.lhs.canonical} ${s.claim.relation} ${s.claim.rhs.canonical}`,
          )
          .join("\n");
  const feedback =
    failedCanonicals.length === 0
      ? ""
      : `\n\nThese candidate rhs forms FAILED verification — do not repeat them:\n${failedCanonicals.join("\n")}`;
  return `Problem: ${problem}\n\nVerified steps so far:\n${history}${feedback}\n\nPropose the next step as ${K} candidates.`;
};

/** k-candidate proposal for the next edge (design D1): one call, k variants, temp 0. */
export const proposeCandidates = (
  model: LanguageModel,
  problem: string,
  chain: Step[],
  failedCanonicals: string[],
): Effect.Effect<Candidate[], GenError> =>
  Effect.tryPromise({
    try: () =>
      generateObject({
        model,
        schema: ProposalSchema,
        system: SYSTEM,
        prompt: promptFor(problem, chain, failedCanonicals),
        temperature: 0,
      }),
    catch: (cause) => new GenError({ cause }),
  }).pipe(
    Effect.timeoutFail({
      duration: "45 seconds",
      onTimeout: () => new GenError({ cause: "generation timeout" }),
    }),
    Effect.retry({ times: 2 }),
    Effect.map(({ object }) => object.candidates),
  );
