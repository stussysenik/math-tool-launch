/**
 * Ships KaTeX css+fonts as stable public assets so font preloads can name
 * the exact URLs the stylesheet uses (hashed _next/static paths can't be
 * preloaded reliably). Runs via predev/prebuild; public/katex is gitignored.
 */
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const katexDist = dirname(createRequire(import.meta.url).resolve("katex/dist/katex.min.css"));
const out = join(here, "..", "public", "katex");

mkdirSync(out, { recursive: true });
cpSync(join(katexDist, "katex.min.css"), join(out, "katex.min.css"));
cpSync(join(katexDist, "fonts"), join(out, "fonts"), { recursive: true });
