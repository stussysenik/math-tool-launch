/** Inline math the generator actually writes: \( … \) and $ … $. */
const INLINE_MATH = /\\\((.+?)\\\)|\$([^$\n]+)\$/gs;

/** `at` is the run's offset in the source prose — unique per run, so it keys a list. */
export type ProsePart = { at: number } & (
  | { kind: "text"; value: string }
  | { kind: "math"; latex: string }
);

/**
 * Split a step's prose into text and inline-math runs.
 *
 * The generator writes explanations with LaTeX inside them — "Factor out the
 * common factor \(x\)" — because that is how anyone writes mathematics. Printed
 * as plain text the student reads the backslashes; the live walkthrough (task
 * 6.2) showed `\(\frac{d}{dx}(x^{2}e^{3x}) = 2x e^{3x}\)` on most steps.
 *
 * Pure and environment-neutral on purpose: the client island renders the math
 * runs with client KaTeX, the static replay renders them on the server, and
 * neither can drift from the other — the same split that lhs/rhs already get.
 * Prose with no math comes back as a single text run, so this costs nothing
 * when there is nothing to render.
 */
export const splitProse = (text: string): ProsePart[] => {
  const parts: ProsePart[] = [];
  let cursor = 0;

  for (const match of text.matchAll(INLINE_MATH)) {
    const latex = match[1] ?? match[2];
    if (latex === undefined) continue;
    if (match.index > cursor)
      parts.push({ at: cursor, kind: "text", value: text.slice(cursor, match.index) });
    parts.push({ at: match.index, kind: "math", latex });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) parts.push({ at: cursor, kind: "text", value: text.slice(cursor) });

  return parts;
};
