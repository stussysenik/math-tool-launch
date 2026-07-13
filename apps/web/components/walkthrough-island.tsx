"use client";

import { useMachine } from "@xstate/react";
import type { FactoryEvent } from "@math/factory";
import { sessionMachine, type SessionEvent } from "@math/machines";
import { useCallback, useRef } from "react";
import { useUiPrefs } from "../lib/prefs";
import { MathExpr } from "./math-expr";
import { StepRow } from "./step-row";

const SUPPORTED = [
  "Differentiation and integration",
  "Limits and series",
  "Complex numbers and polar forms",
  "ODEs, Laplace and Fourier transforms",
  "Linear algebra and vector calculus",
];

/** Incremental SSE reader: buffers chunks, emits one FactoryEvent per block. */
async function readSSE(res: Response, onEvent: (e: FactoryEvent) => void): Promise<void> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- SSE chunks arrive strictly in order
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const dataLine = block.split("\n").find((l) => l.startsWith("data: "));
      if (dataLine) onEvent(JSON.parse(dataLine.slice(6)) as FactoryEvent);
    }
  }
}

const toSessionEvent = (e: FactoryEvent): SessionEvent =>
  e.type === "step"
    ? { type: "STEP", step: e.step }
    : e.type === "badge"
      ? { type: "BADGE", stepId: e.stepId, tier2Lean: e.tier2Lean }
      : e.type === "final"
        ? { type: "FINAL", chain: e.chain }
        : { type: "REFUSAL", chain: e.chain };

export function WalkthroughIsland() {
  const [snap, send] = useMachine(sessionMachine);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const showProse = useUiPrefs((s) => s.showProse);
  const toggleProse = useUiPrefs((s) => s.toggleProse);

  const stream = useCallback(
    async (problem: string) => {
      try {
        const res = await fetch("/api/solve", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ problem }),
        });
        if (!res.ok || !res.body) throw new Error(`engine answered ${res.status}`);
        await readSSE(res, (e) => send(toSessionEvent(e)));
      } catch (err) {
        send({
          type: "STREAM_ERROR",
          message: err instanceof Error ? err.message : "stream failed",
        });
      }
    },
    [send],
  );

  const submit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      const problem = inputRef.current?.value.trim();
      if (!problem) return;
      send({ type: "SUBMIT", problem });
      void stream(problem);
    },
    [send, stream],
  );

  const busy = snap.matches("classifying") || snap.matches("streaming");

  return (
    <section aria-label="Verified walkthrough">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label htmlFor="problem" className="text-sm font-medium text-zinc-700">
          Your problem
        </label>
        <textarea
          id="problem"
          ref={inputRef}
          rows={2}
          required
          disabled={busy}
          placeholder="Differentiate x^2 * e^(3x) with respect to x."
          className="resize-none rounded-lg border border-zinc-300 bg-white px-4 py-3 text-base shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        />
        <div className="flex items-center justify-between">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
          >
            {busy ? "Verifying each step…" : "Solve and verify"}
          </button>
          <label className="flex items-center gap-2 text-sm text-zinc-500">
            <input type="checkbox" checked={showProse} onChange={toggleProse} />
            Show explanations
          </label>
        </div>
      </form>

      {snap.matches("classifying") ? (
        <output className="mt-8 block text-sm text-zinc-500">
          Checking this is something we can verify…
        </output>
      ) : null}

      {snap.context.steps.length > 0 ? (
        <ol aria-label="Verified steps" className="mt-8 list-none">
          {snap.context.steps.map((step) => (
            <StepRow
              key={step.id}
              step={step}
              tier2={snap.context.badges[step.id]}
              showProse={showProse}
            />
          ))}
        </ol>
      ) : null}

      {snap.matches("solved") && snap.context.chain?.finalAnswer ? (
        <p className="mt-6 flex items-baseline justify-between rounded-lg bg-white px-4 py-3 text-lg shadow-sm ring-1 ring-zinc-200">
          <span>
            <span className="mr-2 text-sm font-medium uppercase tracking-wide text-zinc-400">
              Answer
            </span>
            <MathExpr latex={snap.context.chain.finalAnswer.latex} />
          </span>
          <span className="text-xs text-zinc-400">every step above is machine-checked</span>
        </p>
      ) : null}

      {snap.matches("refused") ? (
        <div
          className="mt-8 rounded-lg border border-zinc-200 bg-white p-5"
          role="note"
          aria-label="Not supported yet"
        >
          <h2 className="font-serif text-lg text-zinc-900">This one we won&apos;t fake.</h2>
          <p className="mt-2 text-sm text-zinc-600">{snap.context.refusalReason}</p>
          <p className="mt-4 text-sm font-medium text-zinc-700">Paste any of these instead:</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-zinc-600">
            {SUPPORTED.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {snap.matches("failed") ? (
        <div className="mt-8 rounded-lg border border-red-200 bg-red-50 p-5" role="alert">
          <p className="text-sm text-red-800">The stream dropped: {snap.context.error}</p>
          <button
            type="button"
            onClick={() => {
              send({ type: "RETRY" });
              void stream(snap.context.problem);
            }}
            className="mt-3 rounded-lg bg-red-800 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            Retry this problem
          </button>
        </div>
      ) : null}
    </section>
  );
}
