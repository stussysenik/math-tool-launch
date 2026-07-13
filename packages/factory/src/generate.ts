import { generateObject, type LanguageModel } from "ai";
import { Effect } from "effect";
import type { Step } from "@math/core-domain";
import { z } from "zod";
import { GenError } from "./errors";

/**
 * What the model proposes per candidate — StepSchema minus the verification
 * block (verification is the oracle's to write, never the model's) plus the
 * chain-termination flag.
 *
 * Deliberately free of `minLength`/`minItems`/`maxItems`: this schema is sent
 * over the wire as a strict JSON Schema, and strict structured-output backends
 * (Cerebras, OpenAI) reject those keywords outright with a 400. They bought no
 * safety here anyway — an empty or garbage `canonical` fails CAS verification,
 * which is the actual gate. Candidate count is enforced below, in code.
 */
const CandidateSchema = z.object({
  claim: z.object({
    lhs: z.object({ latex: z.string(), canonical: z.string() }),
    rhs: z.object({ latex: z.string(), canonical: z.string() }),
    relation: z.enum(["eq", "equiv", "solution-set"]),
    context: z.array(z.string()),
  }),
  justification: z.object({ rule: z.string(), cite: z.string() }),
  prose: z.string(),
  isFinal: z.boolean(),
});
export type Candidate = z.infer<typeof CandidateSchema>;

const ProposalSchema = z.object({
  candidates: z.array(CandidateSchema),
});

const SYSTEM = `You produce ONE next step of a verified mathematical solution, as 3 candidate variants.

Every claim is machine-checked by a CAS. A claim that is not TRUE is rejected and
your step is thrown away.

Relations:
- "eq" — a rewrite: lhs and rhs denote the same thing. The default.
- "solution-set" — solving an equation for its unknown. lhs MUST be Eq(expr, expr)
  with exactly ONE unknown; rhs MUST be the FiniteSet of ALL its solutions, e.g.
  FiniteSet(2, 3). Writing "x" = "2" as an "eq" claim asserts that the expression x
  equals the expression 2 — false, and it will be rejected. A missing or spurious
  root also fails.

Rules:
- "canonical" fields MUST be valid SymPy expressions (e.g. "2*x*exp(3*x)", never LaTeX).
- "latex" fields MUST be LaTeX for display, never SymPy source. Write
  "(x-2)(x-3) = 0", not "(x - 2)*(x - 3) = 0" — the asterisks render literally.
- lhs MUST carry the operator, not the bare function. To take a derivative, the
  lhs is diff(f, x) — NOT f. Writing "x**2*exp(3*x)" = "2*x*exp(3*x) + 3*x**2*exp(3*x)"
  claims a function equals its own derivative: false, and it will be rejected.
  Use diff(f, x), Integral(f, x), Limit(f, x, a), Sum(f, (n, a, b)).
- For an INDEFINITE integral, write the constant of integration: Integral(2*x, x) =
  x**2 + C. Equality there is checked by differentiating both sides, so "+ C" is
  correct and costs you nothing. (A definite integral has a value — no constant.)
- "prose" is one plain sentence for a student. Any mathematics in it goes in \\( … \\),
  never SymPy source: write "factor out \\(x\\) from \\(3x^{2}+2x\\)", not
  "factor x from 3*x**2+2*x".
- Keep steps small: one rule application per step.
- "justification.rule" is a machine id like "deriv.product_rule"; "cite" is the human-facing theorem/definition name.
- Set "isFinal": true only when rhs is the fully simplified final answer.
- The 3 candidates should be genuinely different framings of the next step, not copies.`;

export const K = 3;

/**
 * Hard ceiling on a single proposal. Reasoning models bill "thinking" against
 * the output budget, and an unbounded one can spend the entire budget reasoning
 * and emit zero text tokens — the call then fails with finishReason "length"
 * and no JSON at all, which reads downstream as "generation is down". Bounding
 * it turns a silent stall into a fast, honest failure.
 */
const MAX_OUTPUT_TOKENS = 8192;

/**
 * How long a single proposal may take. This is a claim about the provider, not
 * about the maths, so it is tunable: Cerebras answers in ~1s, while a hosted
 * NIM endpoint queues and returns the same prompt anywhere from 3s to 130s.
 * Too low and legitimate slow responses are killed and scored as refusals —
 * the engine blaming the problem for the provider's queue.
 */
const GEN_TIMEOUT_MS = Number(process.env["FACTORY_GEN_TIMEOUT_MS"] ?? 45_000);

/**
 * Transient-error retries *inside* one proposal. The AI SDK backs off
 * exponentially (2s, 4s, 8s, …) and honours 429, so this is the dial for
 * riding out a rate limit rather than mistaking it for a verdict: on a capped
 * provider a 429 would otherwise surface as "I could not generate a next step"
 * and be scored as a refusal — throttling misreported as judgement, which is
 * the one thing this engine must never do. Raise it (with GEN_TIMEOUT_MS) when
 * running an eval against a rate-limited key.
 */
const MAX_RETRIES = Number(process.env["FACTORY_MAX_RETRIES"] ?? 2);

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
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        maxRetries: MAX_RETRIES,
      }),
    catch: (cause) => new GenError({ cause }),
  }).pipe(
    Effect.timeoutFail({
      duration: `${GEN_TIMEOUT_MS} millis`,
      onTimeout: () => new GenError({ cause: "generation timeout" }),
    }),
    Effect.retry({ times: 2 }),
    Effect.flatMap(({ object }) =>
      object.candidates.length === 0
        ? Effect.fail(new GenError({ cause: "model proposed zero candidates" }))
        : Effect.succeed(object.candidates.slice(0, K)),
    ),
  );
