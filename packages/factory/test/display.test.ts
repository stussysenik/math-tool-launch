import { describe, expect, it } from "vitest";
import type { Claim } from "@math/core-domain";
import { looksLikeSympySource, repairDisplay } from "../src/display";
import { scriptedVerifier } from "./helpers";

/**
 * Task 6.2 (live-browser run) found the generator writing SymPy source into the
 * `latex` slot on roughly one step per solve. The strings below are verbatim
 * from those live streams, not invented.
 */
const LIVE_SOURCE = [
  String.raw`diff(x**2, x)\,exp(3*x) + x**2\,diff(exp(3*x), x)`,
  "exp(3*x)*x*(3*x+2)",
  "exp(3*x)*(3*x**2+2*x)",
  "2*x*exp(3*x) + x**2*diff(exp(3*x), x)",
];

const LIVE_LATEX = [
  String.raw`\frac{d}{dx}\bigl(x^{2}e^{3x}\bigr)`,
  String.raw`2x e^{3x} + 3x^{2} e^{3x}`,
  String.raw`x \left(3 x + 2\right) e^{3 x}`,
  String.raw`\int x e^{2 x}\, dx`,
  String.raw`\left\{2, 3\right\}`,
  String.raw`\exp\left(3x\right)`, // a backslashed command is not a bare call
];

describe("looksLikeSympySource", () => {
  it.each(LIVE_SOURCE)("flags source that reached the page: %s", (latex) => {
    expect(looksLikeSympySource(latex)).toBe(true);
  });

  it.each(LIVE_LATEX)("leaves real latex alone: %s", (latex) => {
    expect(looksLikeSympySource(latex)).toBe(false);
  });
});

const claim = (lhsLatex: string, rhsLatex: string): Claim => ({
  lhs: { latex: lhsLatex, canonical: "diff(x**2, x)*exp(3*x)" },
  rhs: { latex: rhsLatex, canonical: "exp(3*x)*x*(3*x+2)" },
  relation: "eq",
  context: [],
});

describe("repairDisplay", () => {
  it("re-renders only the side holding source, from that side's canonical", async () => {
    const verifier = scriptedVerifier([["passed"]], (c) => `LATEX(${c})`);
    const dirty = claim(String.raw`\frac{d}{dx}x^{2}`, "exp(3*x)*x*(3*x+2)");

    const fixed = await repairDisplay(dirty, verifier);

    // clean side untouched — the canonical could not reproduce this notation
    expect(fixed.lhs.latex).toBe(String.raw`\frac{d}{dx}x^{2}`);
    expect(fixed.rhs.latex).toBe("LATEX(exp(3*x)*x*(3*x+2))");
    // and only the dirty side cost a round trip
    expect(verifier.renderCalls).toEqual([["exp(3*x)*x*(3*x+2)"]]);
  });

  it("never touches the canonical — display is repaired, the proof is not", async () => {
    const verifier = scriptedVerifier([["passed"]], (c) => `LATEX(${c})`);
    const dirty = claim("exp(3*x)*x*(3*x+2)", "exp(3*x)*x*(3*x+2)");

    const fixed = await repairDisplay(dirty, verifier);

    expect(fixed.lhs.canonical).toBe(dirty.lhs.canonical);
    expect(fixed.rhs.canonical).toBe(dirty.rhs.canonical);
    expect(fixed.relation).toBe("eq");
  });

  it("keeps the original latex when the verifier cannot render it", async () => {
    // "" is the sidecar's answer for anything it fails to render. Blanking the
    // step would be worse than the garbled display it was meant to fix.
    const verifier = scriptedVerifier([["passed"]], () => "");
    const dirty = claim("exp(3*x)*x*(3*x+2)", "2*x");

    const fixed = await repairDisplay(dirty, verifier);

    expect(fixed.lhs.latex).toBe("exp(3*x)*x*(3*x+2)");
    expect(fixed.rhs.latex).toBe("2*x");
  });

  it("costs nothing when the latex is already clean", async () => {
    const verifier = scriptedVerifier([["passed"]], (c) => `LATEX(${c})`);
    const clean = claim(String.raw`\frac{d}{dx}x^{2}`, String.raw`2x e^{3x}`);

    const fixed = await repairDisplay(clean, verifier);

    expect(fixed).toEqual(clean);
    expect(verifier.renderCalls).toEqual([]);
  });
});
