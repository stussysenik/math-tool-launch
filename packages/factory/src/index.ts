/**
 * Public surface — Promise/AsyncIterable only, no Effect types (design D3).
 */
export type { FactoryEvent } from "./events";
export { looksLikeSympySource, repairDisplay } from "./display";
export { modelFromEnv } from "./env";
export { cachedVerifier, claimHash } from "./ports";
export type { Tier1Verdict, Tier2Verdict, VerdictCache, Verifier } from "./ports";
export { encodeSSE, parseSSE, toSSEStream } from "./sse";
export { httpVerifier } from "./verify";
export { type FactoryDeps, MAX_ROUNDS, MAX_STEPS, solve } from "./solve";
