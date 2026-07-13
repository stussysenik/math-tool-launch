import type { Claim } from "@math/core-domain";
import type { Verifier } from "./ports";

/**
 * SymPy source sitting in a claim's `latex` slot.
 *
 * `latex` and `canonical` are two independent strings the generator writes, and
 * it does not always keep them apart: live solves put `diff(x**2, x)\,exp(3*x)`
 * and `exp(3*x)*x*(3*x+2)` into the display field, roughly one step per solve.
 * They reach KaTeX and render as themselves.
 *
 * Two tells, neither of which occurs in real LaTeX. An asterisk: LaTeX spells
 * multiplication `\cdot`, `\times`, or juxtaposition, never `*` (and never
 * `**`). A bare function call: LaTeX writes `\exp(...)`, `\int`, `\frac` — the
 * command *is* the backslash, so `exp(`, `diff(`, `Integral(` unescaped is
 * source. Both lookarounds exclude a preceding backslash or word character, so
 * `\exp\left(3x\right)` and a variable named `fexp(` are left alone.
 */
const SOURCE_TELLS = [
  /\*/,
  /(?<![\\\w])(?:diff|exp|log|ln|sqrt|sin|cos|tan|sec|csc|cot|asin|acos|atan|sinh|cosh|tanh|Abs|factorial|Integral|Derivative|Limit|Sum|Product|Eq|FiniteSet|Interval|Matrix|solveset|Rational|Pow|Add|Mul)\s*\(/,
];

export const looksLikeSympySource = (latex: string): boolean =>
  SOURCE_TELLS.some((tell) => tell.test(latex));

/**
 * Repair a verified claim's display without touching what was proved.
 *
 * Only the sides that failed `looksLikeSympySource` are re-rendered, and they
 * are re-rendered *from the canonical* — the exact string the CAS consumed — so
 * the repaired display cannot drift from the verdict above it. A side whose
 * latex is already LaTeX is left exactly as written: the canonical cannot
 * reproduce it. `diff(...)` is a SymPy *function* form and evaluates on
 * sympify, so rendering step one's canonical returns the derivative it was
 * asking us to take, erasing the `d/dx` the generator correctly wrote. Deriving
 * everything would trade a rare garbled step for a uniformly notation-less one.
 *
 * The verifier answers `""` for anything it cannot render; we then keep the
 * original latex. A repair that cannot be made honestly is not made at all —
 * the step still carries the ✓ it earned on its canonical.
 */
export const repairDisplay = async (claim: Claim, verifier: Verifier): Promise<Claim> => {
  const sides = (["lhs", "rhs"] as const).filter((side) => looksLikeSympySource(claim[side].latex));
  if (sides.length === 0) return claim;

  const rendered = await verifier
    .render(sides.map((side) => claim[side].canonical))
    .catch(() => [] as string[]);

  const repaired = { ...claim };
  sides.forEach((side, i) => {
    const latex = rendered[i];
    if (latex) repaired[side] = { ...claim[side], latex };
  });
  return repaired;
};
