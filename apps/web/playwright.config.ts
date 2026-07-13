import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";

/**
 * Next loads `.env.local` for the app under test; Playwright's own process does
 * not. Without this the live-solve spec sees no `CEREBRAS_API_KEY`, skips itself,
 * and the suite reports green having never run the one test that talks to the
 * real engine. CI has no key and still skips — honestly, because none is set.
 */
const ENV_LOCAL = resolve(__dirname, "../../.env.local");
if (existsSync(ENV_LOCAL)) process.loadEnvFile(ENV_LOCAL);

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  use: { baseURL: "http://localhost:3100" },
  webServer: {
    command: "pnpm start --port 3100",
    url: "http://localhost:3100",
    reuseExistingServer: !process.env["CI"],
    timeout: 60_000,
  },
});
