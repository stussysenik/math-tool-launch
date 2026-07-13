import { Fragment } from "react";
import type { Step } from "@math/core-domain";
import { renderToString } from "katex";
import { KatexAssets } from "../../../components/katex-assets";
import { StepRowLayout } from "../../../components/step-row-layout";
import { splitProse } from "../../../lib/prose-parts";

/**
 * Lighthouse fixture (task 4.3): the walkthrough page's worst case — a
 * 20-step chain fully rendered through the production StepRow components.
 * Perf ≥95 and CLS = 0 are asserted against this page in CI.
 */

const step = (i: number): Step => ({
  id: `p-fixture-s${i + 1}`,
  claim: {
    lhs: { latex: `\\int x^{${i + 1}} e^{x}\\,dx`, canonical: `Integral(x**${i + 1}*exp(x), x)` },
    rhs: {
      latex: `x^{${i + 1}} e^{x} - ${i + 1}\\int x^{${i}} e^{x}\\,dx`,
      canonical: `x**${i + 1}*exp(x) - ${i + 1}*Integral(x**${i}*exp(x), x)`,
    },
    relation: "eq",
    context: [],
  },
  justification: { rule: "integ.by_parts", cite: "Integration by parts (Boas §5.2)" },
  prose: "Reduce the power by one with u = xⁿ, dv = eˣ dx.",
  verification: {
    tier0Parsed: true,
    tier1Cas: "passed",
    tier2Lean: i % 2 === 0 ? "certified" : "unavailable",
  },
});

const STEPS = Array.from({ length: 20 }, (_, i) => step(i));
const tier2Of = (s: Step) =>
  s.verification.tier2Lean === "pending" ? undefined : s.verification.tier2Lean;

/** Static replay: KaTeX renders on the server (design D4) — zero hydration shift. */
const Tex = ({ latex }: { latex: string }) => (
  <span
    // biome-ignore lint: server-rendered KaTeX output is the whole point here
    dangerouslySetInnerHTML={{
      __html: renderToString(latex, { throwOnError: false, output: "html" }),
    }}
  />
);

/** Same split the live island uses, rendered server-side — the two cannot drift. */
const ProseTex = ({ text }: { text: string }) => (
  <>
    {splitProse(text).map((part) =>
      part.kind === "math" ? (
        <Tex key={part.at} latex={part.latex} />
      ) : (
        <Fragment key={part.at}>{part.value}</Fragment>
      ),
    )}
  </>
);

export default function WalkthroughFixturePage() {
  return (
    <>
      <KatexAssets />
      <main className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="font-serif text-3xl tracking-tight text-zinc-900">20-step fixture chain</h1>
        <ol aria-label="Verified steps" className="mt-8 list-none">
          {STEPS.map((s) => (
            <StepRowLayout
              key={s.id}
              lhs={<Tex latex={s.claim.lhs.latex} />}
              rhs={<Tex latex={s.claim.rhs.latex} />}
              relation={s.claim.relation}
              rule={s.justification.rule}
              cite={s.justification.cite}
              prose={<ProseTex text={s.prose} />}
              tier2={tier2Of(s)}
            />
          ))}
        </ol>
      </main>
    </>
  );
}
