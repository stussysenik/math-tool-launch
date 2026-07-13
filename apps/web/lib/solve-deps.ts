import { cachedVerifier, type FactoryDeps, httpVerifier, modelFromEnv } from "@math/factory";
import { pgVerdictCache } from "@math/db";

/**
 * Production dependency wiring for the solve route. Kept in its own module
 * so route tests can mock it without touching the bridge logic.
 */
export const makeSolveDeps = (): FactoryDeps => {
  const verifier = httpVerifier(process.env["VERIFIER_URL"] ?? "http://localhost:8100");
  const databaseUrl = process.env["DATABASE_URL"];
  return {
    model: modelFromEnv(),
    verifier: databaseUrl ? cachedVerifier(verifier, pgVerdictCache(databaseUrl)) : verifier,
  };
};
