"use client";

import { Fragment } from "react";
import { splitProse } from "../lib/prose-parts";
import { MathExpr } from "./math-expr";

/**
 * A step's prose with its inline math rendered, for the live stream.
 *
 * Prose is the model's explanation, not a claim: nothing in it is verified, and
 * rendering it prettily does not pretend otherwise. The ✓ badge belongs to the
 * claim above, which is the part a CAS actually proved.
 */
export function MathProse({ text }: { text: string }) {
  return (
    <>
      {splitProse(text).map((part) =>
        part.kind === "math" ? (
          <MathExpr key={part.at} latex={part.latex} />
        ) : (
          <Fragment key={part.at}>{part.value}</Fragment>
        ),
      )}
    </>
  );
}
