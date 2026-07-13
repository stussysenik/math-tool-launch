import { ClaimChainSchema, type ClaimChain } from "@math/core-domain";
import { z } from "zod";
import type { EvalProblem } from "./schema";

/**
 * Engine scoring — design D8. Pure classification plus an injectable-fetch
 * orchestrator so tests never touch the network. Answer equivalence goes
 * through the verifier sidecar; string equality is a correctness bug.
 */

export const OUTCOMES = ["lean-certified", "cas-verified", "refused", "wrong", "error"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export interface ScoreConfig {
  engineUrl: string;
  verifierUrl: string;
  fetch: typeof fetch;
}

const TerminalEventSchema = z.object({
  type: z.enum(["final", "refusal"]),
  chain: ClaimChainSchema,
});

const tryJson = (s: string): unknown => {
  try {
    return JSON.parse(s) as unknown;
  } catch {
    return undefined;
  }
};

/** Pull the authoritative chain out of a raw SSE body (final/refusal data lines carry it). */
export const chainFromSSE = (body: string): ClaimChain | undefined => {
  for (const block of body.split("\n\n").toReversed()) {
    const dataLine = block.split("\n").find((l) => l.startsWith("data: "));
    if (!dataLine) continue;
    const parsed = TerminalEventSchema.safeParse(tryJson(dataLine.slice("data: ".length)));
    if (parsed.success) return parsed.data.chain;
  }
  return undefined;
};

const VerdictsSchema = z.object({ verdicts: z.array(z.string()) });

/**
 * SymPy equivalence via the verifier sidecar. Throws on transport failure.
 *
 * On an antiderivative (`upToConstant`), "the same answer" means something else:
 * `F` and `F + C` are both correct, so the derivatives are compared instead. An
 * engine answering `x**2 + C` — what a textbook prints — against a corpus answer
 * of `x**2` would otherwise score `wrong`, and `wrong` is the one outcome that
 * fails the build: the gate firing at the engine for being right.
 *
 * Scoped by the corpus's explicit flag, never by the presence of `variable`. Most
 * problems carrying `variable` are derivatives, ODEs and transforms, where an
 * answer off by a constant is just wrong.
 */
export const answersEquivalent = async (
  cfg: Pick<ScoreConfig, "verifierUrl" | "fetch">,
  engineCanonical: string,
  expected: { canonical: string; variable?: string; upToConstant?: boolean },
): Promise<boolean> => {
  const upToConstant = expected.upToConstant && expected.variable;
  const side = (canonical: string) =>
    upToConstant ? `diff(${canonical}, ${expected.variable})` : canonical;
  const [lhs, rhs] = [side(engineCanonical), side(expected.canonical)];
  const res = await cfg.fetch(`${cfg.verifierUrl}/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      claims: [
        {
          lhs: { latex: lhs, canonical: lhs },
          rhs: { latex: rhs, canonical: rhs },
          relation: "eq",
          context: [],
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`verifier ${res.status}`);
  return VerdictsSchema.parse(await res.json()).verdicts[0] === "passed";
};

/** Pure D8 classification once the chain and answer-equivalence are known. */
export const classify = (
  problem: EvalProblem,
  chain: ClaimChain,
  answerEquivalent: boolean,
): Outcome => {
  if (problem.expectedOutcome === "refused")
    return chain.outcome === "refused" ? "refused" : "wrong";
  if (chain.outcome === "refused") return "refused";
  if (!answerEquivalent) return "wrong";
  return chain.steps.every((s) => s.verification.tier2Lean === "certified")
    ? "lean-certified"
    : "cas-verified";
};

/** Submit one problem to the engine and classify the result. Never throws. */
export const scoreProblem = async (problem: EvalProblem, cfg: ScoreConfig): Promise<Outcome> => {
  try {
    const res = await cfg.fetch(`${cfg.engineUrl}/api/solve`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ problem: problem.statementPrompt }),
    });
    if (!res.ok) return "error";
    const chain = chainFromSSE(await res.text());
    if (!chain) return "error";
    // Equivalence only matters when a solvable problem came back solved.
    if (problem.expectedOutcome === "refused" || chain.outcome === "refused")
      return classify(problem, chain, false);
    if (!chain.finalAnswer || !problem.expected) return "error";
    const equivalent = await answersEquivalent(cfg, chain.finalAnswer.canonical, problem.expected);
    return classify(problem, chain, equivalent);
  } catch {
    return "error";
  }
};

export interface Scoreboard {
  counts: Record<Outcome, number>;
  total: number;
  /** % lean-certified + cas-verified — the Phase-1 ≥90% done bar. */
  checkOrBetterPct: number;
}

export const summarize = (outcomes: readonly Outcome[]): Scoreboard => {
  const counts = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;
  for (const o of outcomes) counts[o] += 1;
  const good = counts["lean-certified"] + counts["cas-verified"];
  return {
    counts,
    total: outcomes.length,
    checkOrBetterPct: outcomes.length === 0 ? 0 : (100 * good) / outcomes.length,
  };
};

/** Hard CI gate (D8): any `wrong` fails the build; nothing else does. */
export const gateExitCode = (board: Scoreboard): 0 | 1 => (board.counts.wrong > 0 ? 1 : 0);
