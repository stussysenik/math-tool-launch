/* oxlint-disable no-await-in-loop -- rejection sampling is inherently
   sequential: each round's prompt consumes the previous round's verdicts,
   and steps stream in chain order. Parallelizing would change semantics. */
import { createHash } from "node:crypto";
import { Effect } from "effect";
import type { LanguageModel } from "ai";
import { type Claim, type ClaimChain, ClaimChainSchema, type Step } from "@math/core-domain";
import { classify, SUPPORTED_CLASSES } from "./classify";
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

const toStep = (id: string, index: number, candidate: Candidate): Step => ({
  id: `${id}-s${index + 1}`,
  claim: { ...candidate.claim, context: candidate.claim.context ?? [] },
  justification: candidate.justification,
  prose: candidate.prose,
  verification: { tier0Parsed: true, tier1Cas: "passed", tier2Lean: "pending" },
});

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

    const step = toStep(id, index, winner);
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
        finalAnswer: winner.claim.rhs,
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
