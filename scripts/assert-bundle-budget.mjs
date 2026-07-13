/**
 * Bundle budget assert — design D7 (amended 2026-07-13, split budget).
 *
 * Reads the Next.js app-build-manifest and fails (exit 1) when any route's
 * first-load gzipped JS exceeds its budget:
 *   - shared shell (the root layout, what every page pays): 105 kB
 *   - any route (walkthrough included once it exists):       170 kB
 *
 * Run after `next build`. Budgets overridable via env for the negative test:
 *   BUDGET_SHELL_KB / BUDGET_ROUTE_KB.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const webDir = join(import.meta.dirname, "..", "apps", "web");
const SHELL_KB = Number(process.env.BUDGET_SHELL_KB ?? 105);
const ROUTE_KB = Number(process.env.BUDGET_ROUTE_KB ?? 170);

const manifest = JSON.parse(readFileSync(join(webDir, ".next", "app-build-manifest.json"), "utf8"));

const gzKb = (files) => {
  const bytes = files
    .filter((f) => f.endsWith(".js"))
    .reduce((n, f) => n + gzipSync(readFileSync(join(webDir, ".next", f))).length, 0);
  return bytes / 1024;
};

let failed = false;
for (const [route, files] of Object.entries(manifest.pages)) {
  const isShell = route === "/layout";
  const budget = isShell ? SHELL_KB : ROUTE_KB;
  const size = gzKb(files);
  const ok = size <= budget;
  if (!ok) failed = true;
  console.log(
    `${ok ? "OK  " : "FAIL"} ${route.padEnd(24)} ${size.toFixed(1).padStart(7)} kB gz  (budget ${budget})`,
  );
}

if (failed) {
  console.error(
    "\nBundle budget exceeded (design D7). Trim the offending route or amend D7 explicitly.",
  );
  process.exit(1);
}
