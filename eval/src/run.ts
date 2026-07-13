import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { EvalCorpusSchema, type EvalProblem } from "./schema";
import { OUTCOMES, gateExitCode, scoreProblem, summarize, type Outcome } from "./score";

/**
 * Eval harness — the project's real progress bar (ADR-0003).
 *
 * Modes:
 *  - No ENGINE_URL: validate the corpus and print its composition. Exit 0/1.
 *  - ENGINE_URL set: submit every problem, score % lean-certified / % cas-verified
 *    / % refused / % wrong / % error (design D8). Any wrong => exit 1.
 *    Answer equivalence goes through the verifier sidecar (VERIFIER_URL).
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

const engineUrl = process.env["ENGINE_URL"];
if (!engineUrl) {
  console.log("\nENGINE_URL not set — engine scoring skipped.");
  process.exit(0);
}

const cfg = {
  engineUrl,
  verifierUrl: process.env["VERIFIER_URL"] ?? "http://localhost:8100",
  fetch,
};

/**
 * Problems are independent, so the only reason to serialize them is provider
 * pressure. Hosted endpoints queue rather than compute — an NVIDIA NIM call
 * ranges 3–130 s for the same prompt — so serializing means waiting in line
 * 350 times. A small worker pool overlaps the waiting; results are still
 * collected by index, so the scoreboard does not depend on completion order.
 * Default 1 keeps the old behaviour for rate-capped providers (Cerebras free
 * allows 5 req/min, where concurrency only buys 429s).
 */
const concurrency = Math.max(1, Number(process.env["EVAL_CONCURRENCY"] ?? 1));

console.log(
  `\nscoring ${parsed.data.length} problems against ${engineUrl} (concurrency ${concurrency})\n`,
);
const outcomes: Outcome[] = Array.from({ length: parsed.data.length });
let cursor = 0;
let done = 0;
const worker = async (): Promise<void> => {
  for (let i = cursor++; i < parsed.data.length; i = cursor++) {
    const problem = parsed.data[i]!;
    // oxlint-disable-next-line no-await-in-loop -- this IS the pool: a worker takes the next problem only once its current one settles. Promise.all here would fire all 70 at the provider at once.
    const outcome = await scoreProblem(problem, cfg);
    outcomes[i] = outcome;
    done += 1;
    console.log(
      `  [${String(done).padStart(3)}/${parsed.data.length}] ${problem.id.padEnd(26)} ${outcome}`,
    );
  }
};
await Promise.all(Array.from({ length: concurrency }, worker));

const board = summarize(outcomes);
console.log("\nscoreboard:");
for (const o of OUTCOMES) {
  const pct = board.total === 0 ? 0 : (100 * board.counts[o]) / board.total;
  console.log(`  ${o.padEnd(16)} ${String(board.counts[o]).padStart(3)}  (${pct.toFixed(1)}%)`);
}
console.log(
  `\n✓ or better: ${board.checkOrBetterPct.toFixed(1)}%  (Phase-1 done bar: ≥90% with zero wrong)`,
);
if (board.counts.wrong > 0) console.error(`\nFAIL: ${board.counts.wrong} problem(s) scored wrong.`);
process.exit(gateExitCode(board));
