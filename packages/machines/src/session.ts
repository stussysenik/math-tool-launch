import type { ClaimChain, Step } from "@math/core-domain";
import { assign, setup } from "xstate";

/**
 * The walkthrough session statechart (design D4) — the one machine in the
 * system. `idle → classifying → streaming → solved | refused | failed`;
 * impossible states (steps rendering while refused, badges without a step)
 * are unrepresentable by construction.
 *
 * The SSE consumer owns the wire; it forwards factory events here. The
 * machine owns truth about the session.
 */

export type Tier2 = "certified" | "failed" | "unavailable";

export interface SessionContext {
  problem: string;
  steps: Step[];
  badges: Record<string, Tier2>;
  chain?: ClaimChain;
  refusalReason?: string;
  error?: string;
}

export type SessionEvent =
  | { type: "SUBMIT"; problem: string }
  | { type: "STEP"; step: Step }
  | { type: "BADGE"; stepId: string; tier2Lean: Tier2 }
  | { type: "FINAL"; chain: ClaimChain }
  | { type: "REFUSAL"; chain: ClaimChain }
  | { type: "STREAM_ERROR"; message: string }
  | { type: "RETRY" }
  | { type: "RESET" };

const fresh = {
  steps: [],
  badges: {},
  chain: undefined,
  refusalReason: undefined,
  error: undefined,
};

export const sessionMachine = setup({
  types: {
    context: {} as SessionContext,
    events: {} as SessionEvent,
  },
}).createMachine({
  id: "walkthrough",
  initial: "idle",
  context: { problem: "", ...fresh },
  states: {
    idle: {
      on: {
        SUBMIT: {
          target: "classifying",
          actions: assign(({ event }) => ({ problem: event.problem, ...fresh })),
        },
      },
    },
    // Between submit and the first factory event: the factory is classifying
    // (or refusing before generation). The first event decides the shape.
    classifying: {
      on: {
        STEP: {
          target: "streaming",
          actions: assign(({ context, event }) => ({ steps: [...context.steps, event.step] })),
        },
        REFUSAL: {
          target: "refused",
          actions: assign(({ event }) => ({
            chain: event.chain,
            refusalReason: event.chain.refusalReason,
          })),
        },
        STREAM_ERROR: {
          target: "failed",
          actions: assign(({ event }) => ({ error: event.message })),
        },
      },
    },
    streaming: {
      on: {
        STEP: {
          actions: assign(({ context, event }) => ({ steps: [...context.steps, event.step] })),
        },
        BADGE: {
          actions: assign(({ context, event }) => ({
            badges: { ...context.badges, [event.stepId]: event.tier2Lean },
          })),
        },
        FINAL: {
          target: "solved",
          actions: assign(({ event }) => ({ chain: event.chain })),
        },
        // mid-chain exhaustion: verified steps existed, then the factory gave up
        REFUSAL: {
          target: "refused",
          actions: assign(({ event }) => ({
            chain: event.chain,
            refusalReason: event.chain.refusalReason,
          })),
        },
        STREAM_ERROR: {
          target: "failed",
          actions: assign(({ event }) => ({ error: event.message })),
        },
      },
    },
    solved: { on: { RESET: "idle" } },
    refused: { on: { RESET: "idle" } },
    failed: {
      on: {
        // retry re-submits the same problem — no partial-chain corruption
        RETRY: {
          target: "classifying",
          actions: assign(() => ({ ...fresh })),
        },
        RESET: "idle",
      },
    },
  },
});
