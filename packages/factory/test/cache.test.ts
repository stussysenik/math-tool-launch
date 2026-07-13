import { describe, expect, it } from "vitest";
import type { Claim } from "@math/core-domain";
import { cachedVerifier, claimHash, type VerdictCache } from "../src/ports";
import { scriptedVerifier } from "./helpers";

const claim = (rhs: string): Claim => ({
  lhs: { latex: "x", canonical: "x**2*exp(3*x)" },
  rhs: { latex: rhs, canonical: rhs },
  relation: "eq",
  context: [],
});

const mapCache = (): VerdictCache & { store: Map<string, string> } => {
  const store = new Map<string, string>();
  return {
    store,
    get: async (k) => store.get(k),
    set: async (k, v) => void store.set(k, v),
  };
};

describe("cachedVerifier (task 2.3)", () => {
  it("second identical claim performs no transport call", async () => {
    const transport = scriptedVerifier([["passed"]]);
    const v = cachedVerifier(transport, mapCache());

    expect(await v.verify([claim("2*x")])).toEqual(["passed"]);
    expect(await v.verify([claim("2*x")])).toEqual(["passed"]);
    expect(transport.verifyCalls).toHaveLength(1);
  });

  it("mixed batch only sends misses, verdicts stay aligned", async () => {
    const cache = mapCache();
    cache.store.set(claimHash(claim("cached_form"), "tier1"), "failed");
    const transport = scriptedVerifier([["passed"]]);
    const v = cachedVerifier(transport, cache);

    const verdicts = await v.verify([claim("cached_form"), claim("new_form")]);
    expect(verdicts).toEqual(["failed", "passed"]);
    expect(transport.verifyCalls[0]).toHaveLength(1);
    expect(transport.verifyCalls[0]![0]!.rhs.canonical).toBe("new_form");
  });

  it("does not cache tier-2 'unavailable' — toolchain absence is not a verdict", async () => {
    const transport = scriptedVerifier([]);
    const v = cachedVerifier(transport, mapCache());

    await v.certify([claim("2*x")]);
    await v.certify([claim("2*x")]);
    expect(transport.certifyCalls).toHaveLength(2);
  });

  it("tier1 and tier2 keys never collide", () => {
    const c = claim("2*x");
    expect(claimHash(c, "tier1")).not.toBe(claimHash(c, "tier2"));
  });
});
