import { z } from "zod";

/**
 * Eval corpus problem spec. Problems are ORIGINAL, authored in the style of
 * OCW 18.01/02/03 and Boas/Kreyszig exercises (see ADR-0003 on licensing).
 */
export const EvalProblemSchema = z.object({
  id: z.string().regex(/^[a-z-]+-\d{3}$/),
  domain: z.enum([
    "algebra",
    "differentiation",
    "integration",
    "limits",
    "series",
    "complex",
    "polar",
    "ode",
    "laplace",
    "fourier",
    "linear-algebra",
    "vector-calculus",
    "partial-derivatives",
    "refusal",
  ]),
  statementLatex: z.string().min(1),
  /** Plain-language prompt as a user would type it. */
  statementPrompt: z.string().min(1),
  expected: z
    .object({
      /** SymPy-parseable canonical answer, checked by equivalence not string match. */
      canonical: z.string().min(1),
      /** The function's argument. Names the variable; says nothing about the answer's form. */
      variable: z.string().optional(),
      /**
       * The answer is an antiderivative, so it is determined only up to an additive
       * constant and `F` and `F + C` are equally correct. Set ONLY on indefinite
       * integrals, and requires `variable`.
       *
       * This is stated, never inferred. Inferring it from `variable` would extend
       * up-to-a-constant scoring to every differentiation, ODE and Laplace answer
       * in the corpus, where an answer off by `+1` is simply wrong — and it would
       * be scored correct. A gate that quietly grades a wrong answer right is worse
       * than no gate.
       */
      upToConstant: z.boolean().optional(),
    })
    .optional(),
  /** What a correct engine does with this problem. */
  expectedOutcome: z.enum(["lean-certified", "cas-verified", "refused"]),
  difficulty: z.number().int().min(1).max(5),
  sourceStyle: z.string(),
});

export const EvalCorpusSchema = z.array(EvalProblemSchema).superRefine((problems, ctx) => {
  const seen = new Set<string>();
  for (const p of problems) {
    if (seen.has(p.id)) ctx.addIssue({ code: "custom", message: `duplicate id: ${p.id}` });
    seen.add(p.id);
    if (p.expectedOutcome !== "refused" && !p.expected)
      ctx.addIssue({
        code: "custom",
        message: `${p.id}: non-refusal problems need an expected answer`,
      });
  }
});

export type EvalProblem = z.infer<typeof EvalProblemSchema>;
