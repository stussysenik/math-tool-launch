import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { EvalCorpusSchema, type EvalProblem } from "./schema";

/**
 * Eval harness — the project's real progress bar (ADR-0003).
 *
 * Modes:
 *  - No ENGINE_URL: validate the corpus and print its composition. Exit 0/1.
 *  - ENGINE_URL set: submit every problem, score % lean-certified / % cas-verified
 *    / % refused / % silently-wrong. Any silently-wrong => exit 1.
 *    (Engine scoring lands with the factory; the interface is fixed here.)
 */

const corpusDir = join(dirname(fileURLToPath(import.meta.url)), "..", "corpus");

const problems: EvalProblem[] = readdirSync(corpusDir)
  .filter((f) => f.endsWith(".json"))
  .flatMap((f) => JSON.parse(readFileSync(join(corpusDir, f), "utf8")) as unknown[])
  .map((p) => p as EvalProblem);

const parsed = EvalCorpusSchema.safeParse(problems);
if (!parsed.success) {
  console.error("CORPUS INVALID:");
  for (const issue of parsed.error.issues) console.error(` - ${issue.message}`);
  process.exit(1);
}

const byDomain = new Map<string, number>();
for (const p of parsed.data) byDomain.set(p.domain, (byDomain.get(p.domain) ?? 0) + 1);

console.log(`corpus OK — ${parsed.data.length} problems`);
for (const [domain, n] of [...byDomain.entries()].toSorted())
  console.log(`  ${domain.padEnd(20)} ${n}`);

const target = 200;
if (parsed.data.length < target)
  console.log(
    `\nNOTE: ${parsed.data.length}/${target} problems — corpus below Phase-1 target (no silent caps).`,
  );

if (!process.env["ENGINE_URL"]) {
  console.log("\nENGINE_URL not set — engine scoring skipped (factory not built yet).");
  process.exit(0);
}

console.error("engine scoring not implemented yet — lands with packages/factory");
process.exit(1);
