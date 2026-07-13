import { describe, expect, it } from "vitest";
import { splitProse } from "../lib/prose-parts";

/**
 * Strings are verbatim from the live walkthrough (task 6.2), where they were
 * printed to the student with the backslashes showing.
 */
const kinds = (text: string) => splitProse(text).map((p) => p.kind);
const maths = (text: string) =>
  splitProse(text).flatMap((p) => (p.kind === "math" ? [p.latex] : []));
const texts = (text: string) =>
  splitProse(text).flatMap((p) => (p.kind === "text" ? [p.value] : []));

describe("splitProse", () => {
  it("renders the inline math the generator writes, not its source", () => {
    const prose = String.raw`Factor out the common factor \(x\) from the polynomial.`;
    expect(kinds(prose)).toEqual(["text", "math", "text"]);
    expect(maths(prose)).toEqual(["x"]);
    expect(texts(prose)).toEqual(["Factor out the common factor ", " from the polynomial."]);
  });

  it("handles math that ends the sentence", () => {
    const prose = String.raw`Hence \(\frac{d}{dx}(x^{2}e^{3x}) = 2x e^{3x}.\)`;
    expect(kinds(prose)).toEqual(["text", "math"]);
    expect(maths(prose)).toEqual([String.raw`\frac{d}{dx}(x^{2}e^{3x}) = 2x e^{3x}.`]);
  });

  it("takes several runs in one sentence, and $…$ as well", () => {
    const prose = String.raw`Factor \(x\) from \(3x^{2}+2x\) to get $x(3x+2)$.`;
    expect(maths(prose)).toEqual(["x", "3x^{2}+2x", "x(3x+2)"]);
    expect(texts(prose)).toEqual(["Factor ", " from ", " to get ", "."]);
  });

  it("leaves prose without math as a single run — no cost when there is nothing to render", () => {
    expect(splitProse("Apply the product rule.")).toEqual([
      { at: 0, kind: "text", value: "Apply the product rule." },
    ]);
  });

  it("keys every run by a distinct source offset", () => {
    const parts = splitProse(String.raw`Factor \(x\) from \(3x^{2}+2x\) now.`);
    expect(new Set(parts.map((p) => p.at)).size).toBe(parts.length);
  });
});
