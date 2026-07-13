import { generateObject, type LanguageModel } from "ai";
import { Effect } from "effect";
import { z } from "zod";
import { ClassifyError } from "./errors";

export type Classification =
  /** `goal` is the problem itself in SymPy form — what a finished chain must land on. */
  { kind: "computational"; goal: string } | { kind: "refuse"; reason: string };

export const SUPPORTED_CLASSES =
  "computational math-methods problems: differentiation, integration, limits, " +
  "series, complex numbers, ODEs, Laplace/Fourier transforms, linear algebra, " +
  "vector calculus, partial derivatives";

const refusal = (what: string): Classification => ({
  kind: "refuse",
  reason:
    `This is ${what}, which I can't machine-verify yet — and I won't hand you ` +
    `unverified steps. I currently support ${SUPPORTED_CLASSES}.`,
});

/** Unambiguous proof-question markers — refused without spending an LLM call. */
const PROOF_RE = /\b(prove|proof|show that|prove or disprove|demonstrate that)\b/i;

const VerdictSchema = z.object({
  category: z.enum(["computational", "word-problem", "proof"]),
  goal: z.string(),
});

const CLASSIFY_PROMPT = `Classify the following math input, and restate it in SymPy form.

- "computational": a symbolic computation over explicit expressions (differentiate, integrate, solve an ODE, sum a series, transform, ...)
- "word-problem": a narrative/story problem that must first be translated into equations
- "proof": asks to prove, show, or justify a general statement

"goal" is the quantity the problem ASKS FOR, as a SymPy expression — the thing a
finished solution has to end up equal to. Carry the operator, do not evaluate it:
  "Find the indefinite integral of x*e^(2x)"  ->  "Integral(x*exp(2*x), x)"
  "Differentiate x^2 e^(3x)"                  ->  "diff(x**2*exp(3*x), x)"
  "Solve x^2 - 5x + 6 = 0"                    ->  "Eq(x**2 - 5*x + 6, 0)"
For a non-computational input, "goal" is the empty string.

Input:
`;

/**
 * Classifier — heuristic fast-path for unambiguous proofs, LLM for the rest.
 * A false "computational" is safe: the chain then fails verification and
 * exits as a refusal (design: risks). A false refusal is honest but rude,
 * so the LLM only sees genuinely ambiguous inputs.
 */
export const classify = (
  problem: string,
  model: LanguageModel,
): Effect.Effect<Classification, ClassifyError> => {
  if (PROOF_RE.test(problem)) return Effect.succeed(refusal("a proof-based question"));

  return Effect.tryPromise({
    try: () =>
      generateObject({
        model,
        schema: VerdictSchema,
        prompt: CLASSIFY_PROMPT + problem,
        temperature: 0,
        // Bounded for the same reason as generate.ts: a reasoning model with an
        // unbounded budget can think until finishReason "length" and return no
        // JSON, which would surface here as an opaque refusal.
        maxOutputTokens: 2048,
        maxRetries: Number(process.env["FACTORY_MAX_RETRIES"] ?? 2),
      }),
    catch: (cause) => new ClassifyError({ cause }),
  }).pipe(
    Effect.timeoutFail({
      // Must exceed the SDK's 429 backoff, or a rate limit is cut short here and
      // resurfaces as a refusal — see FACTORY_MAX_RETRIES in generate.ts.
      duration: `${Number(process.env["FACTORY_CLASSIFY_TIMEOUT_MS"] ?? 15_000)} millis`,
      onTimeout: () => new ClassifyError({ cause: "classify timeout" }),
    }),
    Effect.retry({ times: 1 }),
    Effect.map(({ object }) => {
      if (object.category === "word-problem") return refusal("a word problem");
      if (object.category === "proof") return refusal("a proof-based question");
      return { kind: "computational", goal: object.goal } as const;
    }),
  );
};
