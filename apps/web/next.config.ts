import { loadEnvConfig } from "@next/env";
import bundleAnalyzer from "@next/bundle-analyzer";
import type { NextConfig } from "next";

// Env lives at the monorepo root (one source of truth shared with eval/ and the
// verifier), but Next only looks in apps/web. Without this, CEREBRAS_API_KEY is
// invisible to the solve route and every request 500s on "no provider configured".
// forceReload is required: Next loads apps/web's env before evaluating this file,
// which primes @next/env's module cache and makes a plain second call a no-op.
loadEnvConfig(new URL("../..", import.meta.url).pathname, false, undefined, true);

const nextConfig: NextConfig = {
  experimental: {
    reactCompiler: true,
  },
};

// ANALYZE=true pnpm --filter @math/web build → interactive treemap.
// The CI gate is scripts/assert-bundle-budget.mjs (design D7), not this.
export default bundleAnalyzer({ enabled: process.env.ANALYZE === "true" })(nextConfig);
