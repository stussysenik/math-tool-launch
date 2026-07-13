import type { ClaimChain, Step } from "@math/core-domain";

/**
 * The factory's public stream vocabulary — mirrors the SSE event names in
 * design D2. `step` is only ever emitted after a Tier-1 pass (render gate
 * holds server-side); `final`/`refusal` carry the complete authoritative
 * chain so clients can validate reassembly against ClaimChainSchema.
 */
export type FactoryEvent =
  | { type: "step"; step: Step }
  | { type: "badge"; stepId: string; tier2Lean: "certified" | "failed" | "unavailable" }
  | { type: "final"; chain: ClaimChain }
  | { type: "refusal"; chain: ClaimChain };
