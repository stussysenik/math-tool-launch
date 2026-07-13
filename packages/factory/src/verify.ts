import { Effect, Schedule } from "effect";
import type { Claim } from "@math/core-domain";
import { VerifyError, VerifyTimeout } from "./errors";
import type { Tier1Verdict, Tier2Verdict, Verifier } from "./ports";

const TIMEOUT_MS = 15_000; // batch of k claims, 2 s CAS budget each + transport

const post = <V>(
  base: string,
  path: string,
  claims: Claim[],
): Effect.Effect<V[], VerifyError | VerifyTimeout> =>
  Effect.tryPromise({
    try: async () => {
      const res = await fetch(`${base}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ claims }),
      });
      if (!res.ok) throw new Error(`verifier ${path} → HTTP ${res.status}`);
      const { verdicts } = (await res.json()) as { verdicts: V[] };
      if (verdicts.length !== claims.length)
        throw new Error(
          `verifier ${path} returned ${verdicts.length} verdicts for ${claims.length} claims`,
        );
      return verdicts;
    },
    catch: (cause) => new VerifyError({ cause }),
  }).pipe(
    Effect.timeoutFail({
      duration: TIMEOUT_MS,
      onTimeout: () => new VerifyTimeout({ ms: TIMEOUT_MS }),
    }),
    Effect.retry({ schedule: Schedule.exponential("300 millis"), times: 2 }),
  );

/** HTTP transport to the sidecar. Effect-typed internally, Promise at the port. */
export const httpVerifier = (baseUrl: string): Verifier => ({
  verify: (claims) => Effect.runPromise(post<Tier1Verdict>(baseUrl, "/verify", claims)),
  certify: (claims) => Effect.runPromise(post<Tier2Verdict>(baseUrl, "/certify", claims)),
});
