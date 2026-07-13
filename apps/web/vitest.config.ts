import { defineConfig } from "vitest/config";

// e2e/ belongs to Playwright; vitest owns test/ only.
export default defineConfig({ test: { include: ["test/**/*.test.ts"] } });
