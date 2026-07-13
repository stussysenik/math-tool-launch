import type { ClaimChain, Step } from "@math/core-domain";
import { describe, expect, it } from "vitest";
import type { EvalProblem } from "../src/schema";
import {
  chainFromSSE,
  classify,
  gateExitCode,
  scoreProblem,
  summarize,
  type Outcome,
  type ScoreConfig,
} from "../src/score";

// ---------- fixtures ----------

const problem = (over: Partial<EvalProblem> = {}): EvalProblem => ({
  id: "differentiation-001",
  domain: "differentiation",
  statementLatex: "\\frac{d}{dx}(x^2 e^{3x})",
  statementPrompt: "Differentiate x^2 * e^(3x) with respect to x.",
  expected: { canonical: "2*x*exp(3*x) + 3*x**2*exp(3*x)", variable: "x" },
  expectedOutcome: "cas-verified",
  difficulty: 1,
  sourceStyle: "OCW 18.01 style",
  ...over,
});

const refusalProblem = (): EvalProblem =>
  problem({
    id: "refusal-001",
    domain: "refusal",
    statementPrompt: "Prove that the square root of 2 is irrational.",
    expected: undefined,
    expectedOutcome: "refused",
  });

const step = (tier2Lean: Step["verification"]["tier2Lean"]): Step => ({
  id: "s1",
  claim: {
    lhs: { latex: "a", canonical: "a" },
    rhs: { latex: "a", canonical: "a" },
    relation: "eq",
    context: [],
  },
  justification: { rule: "deriv.product_rule", cite: "Product rule" },
  prose: "",
  verification: { tier0Parsed: true, tier1Cas: "passed", tier2Lean },
});

const solvedChain = (
  answerCanonical: string,
  tiers: Step["verification"]["tier2Lean"][],
): ClaimChain => ({
  problemId: "p1",
  outcome: "solved",
  steps: tiers.map(step),
  finalAnswer: { latex: answerCanonical, canonical: answerCanonical },
});

const refusedChain = (): ClaimChain => ({
  problemId: "p1",
  outcome: "refused",
  refusalReason: "requires natural-language formalization",
  steps: [],
});

const sse = (events: ({ type: string } & Record<string, unknown>)[]): string =>
  events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");

/** Fetch stub routing /api/solve -> SSE body, /verify -> verdict JSON. Records verify payloads. */
const stubFetch = (opts: { sseBody: string; verdict?: string; failEngine?: boolean }) => {
  const verifyCalls: unknown[] = [];
  const fetchImpl: typeof fetch = (url, init) => {
    if (String(url).endsWith("/verify")) {
      verifyCalls.push(JSON.parse(String(init?.body)));
      return Promise.resolve(
        new Response(JSON.stringify({ verdicts: [opts.verdict ?? "passed"] }), { status: 200 }),
      );
    }
    if (opts.failEngine) return Promise.reject(new Error("ECONNREFUSED"));
    return Promise.resolve(new Response(opts.sseBody, { status: 200 }));
  };
  return { fetchImpl, verifyCalls };
};

const serverErrorFetch: typeof fetch = () => Promise.resolve(new Response("boom", { status: 500 }));

const cfgWith = (fetchImpl: typeof fetch): ScoreConfig => ({
  engineUrl: "http://engine.test",
  verifierUrl: "http://verifier.test",
  fetch: fetchImpl,
});

// ---------- chainFromSSE ----------

describe("chainFromSSE", () => {
  it("extracts the chain from the terminal final event, ignoring step events", () => {
    const chain = solvedChain("2*x", ["unavailable"]);
    const body = sse([
      { type: "step", step: step("unavailable") },
      { type: "final", chain },
    ]);
    expect(chainFromSSE(body)?.outcome).toBe("solved");
    expect(chainFromSSE(body)?.finalAnswer?.canonical).toBe("2*x");
  });

  it("returns undefined for a body with no terminal event or malformed data", () => {
    expect(chainFromSSE("event: step\ndata: {not json}\n\n")).toBeUndefined();
    expect(chainFromSSE("")).toBeUndefined();
  });
});

// ---------- classify (pure D8 semantics) ----------

describe("classify", () => {
  it("scores lean-certified when solved, equivalent, and ALL steps are Lean-certified", () => {
    const chain = solvedChain("x", ["certified", "certified"]);
    expect(classify(problem(), chain, true)).toBe("lean-certified");
  });

  it("scores cas-verified when solved and equivalent but some step lacks Lean certification", () => {
    const chain = solvedChain("x", ["certified", "unavailable"]);
    expect(classify(problem(), chain, true)).toBe("cas-verified");
  });

  it("scores wrong when solved but the final answer is not equivalent", () => {
    expect(classify(problem(), solvedChain("x", ["certified"]), false)).toBe("wrong");
  });

  it("scores refused when the engine refuses a solvable problem (honest, not wrong)", () => {
    expect(classify(problem(), refusedChain(), false)).toBe("refused");
  });

  it("scores refused when a refusal control is refused", () => {
    expect(classify(refusalProblem(), refusedChain(), false)).toBe("refused");
  });

  it("scores wrong when the engine solves a refusal-control problem", () => {
    expect(classify(refusalProblem(), solvedChain("42", ["certified"]), true)).toBe("wrong");
  });
});

// ---------- scoreProblem (orchestration with injected fetch) ----------

describe("scoreProblem", () => {
  it("compares an antiderivative up to its constant of integration", async () => {
    // "x**2 + C" is the answer a textbook prints. Compared literally against a
    // corpus answer of "x**2" it scores `wrong` — the one outcome that fails the
    // build — so the gate would fire at the engine for being right.
    const indefinite = problem({
      id: "integration-002",
      domain: "integration",
      expected: { canonical: "x**2", variable: "x", upToConstant: true },
    });
    const { fetchImpl, verifyCalls } = stubFetch({
      sseBody: sse([{ type: "final", chain: solvedChain("x**2 + C", ["unavailable"]) }]),
      verdict: "passed",
    });

    await expect(scoreProblem(indefinite, cfgWith(fetchImpl))).resolves.toBe("cas-verified");

    // Both sides differentiated, so the constant cannot decide the verdict.
    const claim = (
      verifyCalls[0] as { claims: { lhs: { canonical: string }; rhs: { canonical: string } }[] }
    ).claims[0]!;
    expect(claim.lhs.canonical).toBe("diff(x**2 + C, x)");
    expect(claim.rhs.canonical).toBe("diff(x**2, x)");
  });

  it("does NOT relax a derivative answer that is off by a constant", async () => {
    // Regression: `variable` is set on differentiation, ODE and Laplace answers
    // too — it names the argument, it does not mean "up to a constant". Keying
    // the relaxation off it would score an answer that is wrong by +1 as correct,
    // silently, on 26 problems. A gate that grades a wrong answer right is worse
    // than no gate, so the corpus must say `upToConstant` outright.
    const derivative = problem(); // differentiation-001: has `variable`, no upToConstant
    const { fetchImpl, verifyCalls } = stubFetch({
      sseBody: sse([
        {
          type: "final",
          chain: solvedChain("2*x*exp(3*x) + 3*x**2*exp(3*x) + 1", ["unavailable"]),
        },
      ]),
      verdict: "failed",
    });

    await expect(scoreProblem(derivative, cfgWith(fetchImpl))).resolves.toBe("wrong");

    const claim = (verifyCalls[0] as { claims: { lhs: { canonical: string } }[] }).claims[0]!;
    expect(claim.lhs.canonical).not.toContain("diff("); // compared exactly, as it must be
  });

  it("scores cas-verified for an equivalent answer in a different form, via the verifier", async () => {
    // Engine answer differs textually from expected — only SymPy equivalence may decide.
    const chain = solvedChain("exp(3*x)*(2*x + 3*x**2)", ["unavailable"]);
    const { fetchImpl, verifyCalls } = stubFetch({
      sseBody: sse([{ type: "final", chain }]),
      verdict: "passed",
    });

    await expect(scoreProblem(problem(), cfgWith(fetchImpl))).resolves.toBe("cas-verified");

    // Proof the comparison went through the sidecar, not string equality.
    expect(verifyCalls).toEqual([
      {
        claims: [
          {
            lhs: {
              latex: "exp(3*x)*(2*x + 3*x**2)",
              canonical: "exp(3*x)*(2*x + 3*x**2)",
            },
            rhs: {
              latex: "2*x*exp(3*x) + 3*x**2*exp(3*x)",
              canonical: "2*x*exp(3*x) + 3*x**2*exp(3*x)",
            },
            relation: "eq",
            context: [],
          },
        ],
      },
    ]);
  });

  it("scores lean-certified when every step is certified and the verifier passes", async () => {
    const chain = solvedChain("2*x*exp(3*x) + 3*x**2*exp(3*x)", ["certified", "certified"]);
    const { fetchImpl } = stubFetch({ sseBody: sse([{ type: "final", chain }]) });
    await expect(scoreProblem(problem(), cfgWith(fetchImpl))).resolves.toBe("lean-certified");
  });

  it("scores wrong when the verifier says the answers are not equivalent", async () => {
    const chain = solvedChain("x**2", ["certified"]);
    const { fetchImpl } = stubFetch({
      sseBody: sse([{ type: "final", chain }]),
      verdict: "failed",
    });
    await expect(scoreProblem(problem(), cfgWith(fetchImpl))).resolves.toBe("wrong");
  });

  it("scores wrong when the engine solves a refusal control — without calling the verifier", async () => {
    const chain = solvedChain("42", ["certified"]);
    const { fetchImpl, verifyCalls } = stubFetch({ sseBody: sse([{ type: "final", chain }]) });
    await expect(scoreProblem(refusalProblem(), cfgWith(fetchImpl))).resolves.toBe("wrong");
    expect(verifyCalls).toHaveLength(0);
  });

  it("scores refused for a refusal event, without calling the verifier", async () => {
    const { fetchImpl, verifyCalls } = stubFetch({
      sseBody: sse([{ type: "refusal", chain: refusedChain() }]),
    });
    await expect(scoreProblem(problem(), cfgWith(fetchImpl))).resolves.toBe("refused");
    await expect(scoreProblem(refusalProblem(), cfgWith(fetchImpl))).resolves.toBe("refused");
    expect(verifyCalls).toHaveLength(0);
  });

  it("scores error on network failure, non-2xx, or an SSE body with no terminal chain", async () => {
    const net = stubFetch({ sseBody: "", failEngine: true });
    await expect(scoreProblem(problem(), cfgWith(net.fetchImpl))).resolves.toBe("error");

    await expect(scoreProblem(problem(), cfgWith(serverErrorFetch))).resolves.toBe("error");

    const empty = stubFetch({ sseBody: "event: step\ndata: {}\n\n" });
    await expect(scoreProblem(problem(), cfgWith(empty.fetchImpl))).resolves.toBe("error");
  });
});

// ---------- scoreboard + gate ----------

describe("summarize / gateExitCode", () => {
  it("one wrong among N fails the gate (exit 1)", () => {
    const outcomes: Outcome[] = ["lean-certified", "cas-verified", "wrong", "refused"];
    const board = summarize(outcomes);
    expect(board.counts.wrong).toBe(1);
    expect(gateExitCode(board)).toBe(1);
  });

  it("zero wrong passes the gate even below the 90% done bar", () => {
    const board = summarize(["cas-verified", "refused", "error", "refused"]);
    expect(board.checkOrBetterPct).toBe(25);
    expect(gateExitCode(board)).toBe(0);
  });

  it("computes counts and the ✓-or-better percentage", () => {
    const board = summarize(["lean-certified", "lean-certified", "cas-verified", "wrong"]);
    expect(board.total).toBe(4);
    expect(board.counts["lean-certified"]).toBe(2);
    expect(board.checkOrBetterPct).toBe(75);
    expect(summarize([]).checkOrBetterPct).toBe(0);
  });
});
