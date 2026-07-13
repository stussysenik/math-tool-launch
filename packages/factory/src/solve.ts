/* oxlint-disable no-await-in-loop -- rejection sampling is inherently
   sequential: each round's prompt consumes the previous round's verdicts,
   and steps stream in chain order. Parallelizing would change semantics. */
import { createHash } from "node:crypto";
import { Effect } from "effect";
import type { LanguageModel } from "ai";
import { type Claim, type ClaimChain, ClaimChainSchema, type Step } from "@math/core-domain";
import { classify, SUPPORTED_CLASSES } from "./classify";
import { repairDisplay } from "./display";
import type { FactoryEvent } from "./events";
import { type Candidate, proposeCandidates } from "./generate";
import type { Verifier } from "./ports";

export const MAX_STEPS = 24;
export const MAX_ROUNDS = 3;

export interface FactoryDeps {
  model: LanguageModel;
  verifier: Verifier;
}

const problemId = (problem: string): string =>
  `p-${createHash("sha256").update(problem).digest("hex").slice(0, 12)}`;

const refusedChain = (id: string, reason: string): ClaimChain =>
  ClaimChainSchema.parse({ problemId: id, outcome: "refused", refusalReason: reason, steps: [] });

/**
 * A verified candidate becomes a rendered step — the one place display is
 * settled, so it is where a latex slot holding SymPy source gets repaired
 * against the canonical the CAS just proved (see display.ts).
 */
const toStep = async (
  id: string,
  index: number,
  candidate: Candidate,
  verifier: Verifier,
): Promise<Step> => ({
  id: `${id}-s${index + 1}`,
  claim: await repairDisplay(
    { ...candidate.claim, context: candidate.claim.context ?? [] },
    verifier,
  ),
  justification: candidate.justification,
  prose: candidate.prose,
  verification: { tier0Parsed: true, tier1Cas: "passed", tier2Lean: "pending" },
});

/** SymPy class forms that survive sympify unevaluated. An answer still holding one is not an answer. */
const UNEVALUATED = /\b(?:Integral|Derivative|Limit|Sum|Product)\s*\(/;

/**
 * Has the chain already answered the question?
 *
 * `isFinal` is the model's to set, and it is the only thing that ends a chain. When
 * the model forgets, the loop keeps demanding new steps for a solution that is
 * already finished, exhausts its rounds, and refuses — discarding a complete,
 * verified answer. Seen live: six verified steps ending in the correct
 * antiderivative, thrown away as "every candidate step failed machine verification".
 *
 * So on exhaustion we ask the chain instead of the model. A step is the answer iff
 * its lhs *is* the goal — CAS-checked, never string-matched — and its rhs no longer
 * carries an unevaluated operator. Both halves are load-bearing: drop the goal check
 * and `Integral(exp(2*x), x) = exp(2*x)/2`, a sub-integral resolved along the way,
 * gets handed back as the answer to `∫x·e^(2x) dx`. Confidently wrong is the one
 * thing this engine may never be, so a chain that cannot prove it reached the goal
 * still refuses.
 */
const answeringStep = async (
  goal: string,
  steps: Step[],
  verifier: Verifier,
): Promise<Step | undefined> => {
  const closed = steps.filter((s) => !UNEVALUATED.test(s.claim.rhs.canonical));
  if (goal === "" || closed.length === 0) return undefined;

  const claims: Claim[] = closed.map((s) => ({
    lhs: { latex: goal, canonical: goal },
    rhs: s.claim.lhs,
    relation: "eq",
    context: [],
  }));
  const verdicts = await verifier.verify(claims).catch(() => [] as const);
  return closed.findLast((_, i) => verdicts[i] === "passed"); // the last, not the first: sub-results come earlier
};

/**
 * Verifier-guided rejection sampling (design D1): k candidates per edge, one
 * batch Tier-1 call, first pass streams, failed edges resample ≤MAX_ROUNDS,
 * chain cap MAX_STEPS, exhaustion → honest refusal. No step crosses this
 * function's boundary without a Tier-1 pass — the render gate is here, not
 * in the UI.
 *
 * Public surface is a plain AsyncIterable (design D3); Effect stays inside.
 */
export async function* solve(problem: string, deps: FactoryDeps): AsyncIterable<FactoryEvent> {
  const id = problemId(problem);

  const classification = await Effect.runPromise(classify(problem, deps.model)).catch(() => ({
    kind: "refuse" as const,
    reason: `I could not analyze this input. I support ${SUPPORTED_CLASSES}.`,
  }));
  if (classification.kind === "refuse") {
    yield { type: "refusal", chain: refusedChain(id, classification.reason) };
    return;
  }

  const steps: Step[] = [];
  for (let index = 0; index < MAX_STEPS; index++) {
    let winner: Candidate | undefined;
    let generationFailed = false;
    const failedCanonicals: string[] = [];

    for (let round = 0; round < MAX_ROUNDS && winner === undefined; round++) {
      let candidates: Candidate[];
      try {
        candidates = await Effect.runPromise(
          proposeCandidates(deps.model, problem, steps, failedCanonicals),
        );
      } catch {
        generationFailed = true;
        break;
      }
      const claims: Claim[] = candidates.map((c) => ({
        ...c.claim,
        context: c.claim.context ?? [],
      }));
      const verdicts = await deps.verifier.verify(claims);
      const passIdx = verdicts.findIndex((v) => v === "passed");
      if (passIdx >= 0) {
        winner = candidates[passIdx];
      } else {
        failedCanonicals.push(...candidates.map((c) => c.claim.rhs.canonical));
      }
    }

    if (winner === undefined) {
      // Before refusing: the model may simply have run out of steps to take
      // because the chain is already finished.
      if (!generationFailed) {
        const answer = await answeringStep(classification.goal, steps, deps.verifier);
        if (answer) {
          yield {
            type: "final",
            chain: ClaimChainSchema.parse({
              problemId: id,
              outcome: "solved",
              steps,
              finalAnswer: answer.claim.rhs,
            }),
          };
          return;
        }
      }

      // Distinguish the two ways an edge can fail. Conflating them would have
      // the engine blame the verifier for a generator outage — the exact kind
      // of unearned claim this system exists to refuse to make.
      yield {
        type: "refusal",
        chain: refusedChain(
          id,
          generationFailed
            ? "I could not generate a next step — the reasoning model is unavailable or failed to respond. This is an outage on my side, not a judgement about your problem; please retry."
            : "I could not construct a fully verified solution for this problem — every candidate step failed machine verification, and I won't show you unverified work.",
        ),
      };
      return;
    }

    const step = await toStep(id, index, winner, deps.verifier);
    steps.push(step);
    yield { type: "step", step };

    // Tier-2 attempt (design D2: CAS gates the stream, Lean flips badges).
    // /certify is honest-unavailable until the Lean toolchain lands.
    const [tier2] = await deps.verifier.certify([step.claim]).catch(() => ["unavailable" as const]);
    step.verification.tier2Lean = tier2 ?? "unavailable";
    yield { type: "badge", stepId: step.id, tier2Lean: step.verification.tier2Lean };

    if (winner.isFinal) {
      const chain = ClaimChainSchema.parse({
        problemId: id,
        outcome: "solved",
        steps,
        // the repaired rhs, not the candidate's: the answer box is the most-read
        // thing on the page, and `winner.claim` still holds the raw latex.
        finalAnswer: step.claim.rhs,
      });
      yield { type: "final", chain };
      return;
    }
  }

  yield {
    type: "refusal",
    chain: refusedChain(
      id,
      `This solution exceeded ${MAX_STEPS} verified steps without completing — I won't pad a chain I can't finish. Try a more direct formulation.`,
    ),
  };
}
