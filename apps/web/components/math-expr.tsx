"use client";

import { useLayoutEffect, useRef } from "react";

let katexModule: typeof import("katex") | undefined;
let katexPromise: Promise<typeof import("katex")> | undefined;
const loadKatex = () =>
  (katexPromise ??= import("katex").then((m) => {
    katexModule = m;
    return m;
  }));

/**
 * KaTeX for live-streamed expressions. The library is dynamic-imported so it
 * stays out of the route's initial chunks (design D7); static replays render
 * server-side instead (see the fixture page). Once the module is cached,
 * rendering happens in useLayoutEffect — before paint — so a mounting step
 * never flashes raw LaTeX or shifts layout (CLS 0). These components only
 * mount from stream events, post-hydration, so the layout effect never runs
 * during SSR.
 */
export function MathExpr({ latex }: { latex: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const render = (katex: typeof import("katex")) => {
      if (ref.current)
        katex.default.render(latex, ref.current, { throwOnError: false, output: "html" });
    };
    if (katexModule) {
      render(katexModule); // synchronous, pre-paint — no swap visible
      return;
    }
    let alive = true;
    void loadKatex().then((m) => {
      if (alive) render(m);
      return undefined;
    });
    return () => {
      alive = false;
    };
  }, [latex]);

  // The canonical text stands in only while the module first loads.
  return <span ref={ref}>{latex}</span>;
}
