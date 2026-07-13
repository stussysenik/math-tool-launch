"use client";

import type { Step } from "@math/core-domain";
import type { Tier2 } from "@math/machines";
import { MathExpr } from "./math-expr";
import { MathProse } from "./math-prose";
import { StepRowLayout } from "./step-row-layout";

/** Live-stream step row: expressions render through client-side KaTeX. */
export function StepRow({
  step,
  tier2,
  showProse,
}: {
  step: Step;
  tier2: Tier2 | undefined;
  showProse: boolean;
}) {
  return (
    <StepRowLayout
      lhs={<MathExpr latex={step.claim.lhs.latex} />}
      rhs={<MathExpr latex={step.claim.rhs.latex} />}
      relation={step.claim.relation}
      rule={step.justification.rule}
      cite={step.justification.cite}
      prose={showProse ? <MathProse text={step.prose} /> : undefined}
      tier2={tier2}
    />
  );
}
