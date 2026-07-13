import bundleAnalyzer from "@next/bundle-analyzer";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    reactCompiler: true,
  },
};

// ANALYZE=true pnpm --filter @math/web build → interactive treemap.
// The CI gate is scripts/assert-bundle-budget.mjs (design D7), not this.
export default bundleAnalyzer({ enabled: process.env.ANALYZE === "true" })(nextConfig);
