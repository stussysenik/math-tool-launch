import { createHash } from "node:crypto";
import type { Claim } from "@math/core-domain";

/** Tier-1 verdict for one claim. The verifier never says "maybe". */
export type Tier1Verdict = "passed" | "failed";
export type Tier2Verdict = "certified" | "failed" | "unavailable";

/**
 * Transport port to the verifier sidecar. Implementations: HTTP (production),
 * scripted mocks (tests). Verdicts are positionally aligned with claims.
 *
 * `render` is display, not judgement: the sidecar owns SymPy, so it is the only
 * thing that can turn a canonical form back into LaTeX. It answers `""` for
 * anything it cannot render (see display.ts).
 */
export interface Verifier {
  verify(claims: Claim[]): Promise<Tier1Verdict[]>;
  certify(claims: Claim[]): Promise<Tier2Verdict[]>;
  render(canonical: string[]): Promise<string[]>;
}

/**
 * Verdict cache port (claim proved once, ever — design D2). Implementations:
 * Drizzle/Postgres (@math/db), Map (tests). Keys include the tier so a Tier-1
 * pass never masquerades as a certificate.
 */
export interface VerdictCache {
  get(key: string): Promise<string | undefined>;
  set(key: string, verdict: string): Promise<void>;
}

/** hash(lhs.canonical | rhs.canonical | relation | context) per design D2. */
export const claimHash = (claim: Claim, tier: "tier1" | "tier2"): string =>
  createHash("sha256")
    .update(
      [tier, claim.lhs.canonical, claim.rhs.canonical, claim.relation, ...claim.context].join("|"),
    )
    .digest("hex");

/**
 * Wraps a Verifier with a VerdictCache: cached claims never reach the
 * transport (task 2.3 — second identical claim performs no HTTP call).
 */
export const cachedVerifier = (verifier: Verifier, cache: VerdictCache): Verifier => {
  const through = async <V extends string>(
    claims: Claim[],
    tier: "tier1" | "tier2",
    call: (misses: Claim[]) => Promise<V[]>,
    cacheable: (v: V) => boolean,
  ): Promise<V[]> => {
    const keys = claims.map((c) => claimHash(c, tier));
    const hits = await Promise.all(keys.map((k) => cache.get(k)));
    const missIdx = hits.flatMap((h, i) => (h === undefined ? [i] : []));
    const fresh = missIdx.length > 0 ? await call(missIdx.map((i) => claims[i]!)) : [];
    await Promise.all(
      missIdx.map((claimI, freshI) => {
        const v = fresh[freshI]!;
        // "unavailable" is a statement about today's toolchain, not the claim.
        return cacheable(v) ? cache.set(keys[claimI]!, v) : Promise.resolve();
      }),
    );
    const byIdx = new Map(missIdx.map((claimI, freshI) => [claimI, fresh[freshI]!]));
    return claims.map((_, i) => byIdx.get(i) ?? (hits[i] as V));
  };

  return {
    verify: (claims) =>
      through(
        claims,
        "tier1",
        (misses) => verifier.verify(misses),
        () => true,
      ),
    certify: (claims) =>
      through(
        claims,
        "tier2",
        (misses) => verifier.certify(misses),
        (v) => v !== "unavailable",
      ),
    // Straight through: the cache stores verdicts, and a rendering is not one.
    // It is also keyed wrong for it — claimHash deliberately ignores `latex`,
    // so two claims that differ only in display collide on one entry.
    render: (canonical) => verifier.render(canonical),
  };
};
