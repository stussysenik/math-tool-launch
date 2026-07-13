import type { Relation } from "@math/core-domain";
import type { Tier2 } from "@math/machines";
import type { ReactNode } from "react";

/**
 * Shared, environment-neutral step-row markup: the client island fills the
 * expression slots with live KaTeX (<MathExpr>), static replays (fixture,
 * future solution pages) fill them with server-rendered KaTeX HTML — design
 * D4's split, one source of truth for the layout.
 */

/**
 * Fixed-size certificate slot — the zero-CLS contract (design D7). Every
 * rendered step is already ✓ CAS-verified (the server never streams an
 * unverified one); this slot only narrates the Lean certificate: ◌ while
 * pending, ✓✓ when certified, settles at ✓ otherwise.
 */
export function BadgeSlot({ tier2 }: { tier2: Tier2 | undefined }) {
  const slot = "inline-flex w-28 justify-end";
  if (tier2 === "certified") {
    return (
      <span className={slot}>
        <span className="badge-lean">✓✓ Lean-certified</span>
      </span>
    );
  }
  if (tier2 === undefined) {
    return (
      <span className={slot}>
        <span className="badge-pending" title="Lean certificate pending">
          ◌ certificate
        </span>
      </span>
    );
  }
  return (
    <span className={slot}>
      <span className="badge-cas">✓ CAS-verified</span>
    </span>
  );
}

/**
 * The connective must say what the step actually claims. A solution-set step
 * joined by "=" would render `x^2-5x+6=0 = {2,3}` — an equation between an
 * equation and a set, which is false as written. We verify these claims by
 * relation, so we display them by relation too.
 */
const CONNECTIVE: Record<Relation, string> = {
  eq: "=",
  equiv: "=",
  "solution-set": "has solutions",
  implies: "⟹",
  approx: "≈",
};

export function StepRowLayout({
  lhs,
  rhs,
  relation,
  rule,
  cite,
  prose,
  tier2,
}: {
  lhs: ReactNode;
  rhs: ReactNode;
  relation: Relation;
  rule: string;
  cite: string;
  prose?: ReactNode;
  tier2: Tier2 | undefined;
}) {
  return (
    <li className="border-b border-zinc-200 py-4">
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-lg">
          {lhs}
          <span className="mx-2 text-zinc-400">{CONNECTIVE[relation]}</span>
          {rhs}
        </span>
        <BadgeSlot tier2={tier2} />
      </div>
      <div className="mt-1 flex items-baseline gap-3 text-sm">
        <code className="font-mono text-xs text-zinc-400">{rule}</code>
        <span className="text-zinc-500">{cite}</span>
      </div>
      {prose ? <p className="mt-1 text-sm text-zinc-600">{prose}</p> : null}
    </li>
  );
}
