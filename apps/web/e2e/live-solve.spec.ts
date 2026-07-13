import { expect, test } from "@playwright/test";

/**
 * Task 6.2 — the real thing: a fresh user pastes a Boas-style problem and
 * watches the *live* engine stream a verified chain. Every other e2e spec mocks
 * /api/solve, which is what let a real defect through: the generator was writing
 * SymPy source into the `latex` slot, and since KaTeX runs with
 * `throwOnError: false`, it rendered as silent red `.katex-error` text rather
 * than a console error. A mocked stream carries hand-written latex, so no mock
 * could ever have caught it. Hence the assertion that matters here: zero
 * `.katex-error` nodes on output nobody hand-wrote.
 *
 * Needs the inference key and a running verifier, so it is skipped rather than
 * failed when either is absent — a red suite for a missing key teaches nothing.
 */
const LIVE = Boolean(process.env["CEREBRAS_API_KEY"] ?? process.env["GLM_MODAL_KEY"]);

test.describe("live engine", () => {
  test.skip(!LIVE, "no inference key — set CEREBRAS_API_KEY to run the live solve");

  test("a pasted problem streams a verified chain that actually renders", async ({ page }) => {
    test.setTimeout(240_000); // live inference: k candidates × steps, rate-limited

    const consoleErrors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });

    await page.goto("/walkthrough");
    await page.getByLabel("Your problem").fill("Differentiate x^2 * e^(3x) with respect to x.");
    await page.getByRole("button", { name: "Solve and verify" }).click();

    // the answer only renders on a `final` event, so this waits out the stream
    await expect(page.getByText("Answer")).toBeVisible({ timeout: 220_000 });

    const chain = page.getByLabel("Verified steps");
    const steps = chain.getByRole("listitem");
    const count = await steps.count();
    expect(count).toBeGreaterThan(0);

    // every rendered step earned a badge — none reached the page unverified
    await expect(chain.getByText(/✓ CAS-verified|✓✓ Lean-certified/)).toHaveCount(count);

    // …and a citation. The mocked spec can assert the cite's words because it
    // wrote them; here the model does, so assert the shape instead: a machine
    // rule id from the vocabulary, and a human citation beside it that is not
    // blank. A step that cites nothing is a step the student cannot check.
    const rules = await chain.getByRole("code").allTextContents();
    expect(rules).toHaveLength(count);
    expect(rules.filter((r) => !/^[a-z][a-z0-9]*(\.[a-z0-9_]+)+$/.test(r))).toEqual([]);

    const cites = await chain.locator("code + span").allTextContents();
    expect(cites).toHaveLength(count);
    expect(cites.map((c) => c.trim())).not.toContain("");

    // KaTeX never throws here — it paints errors red instead. So ask the DOM.
    await expect(page.locator(".katex-error")).toHaveCount(0);

    // No SymPy source in anything the student reads — claims *or* prose.
    // `**` is the tell that survives rendering: KaTeX legitimately prints \exp
    // as "exp(", so a bare function name proves nothing once it is on the page.
    expect(await chain.innerText()).not.toMatch(/\*\*/);

    expect(consoleErrors).toEqual([]);
  });
});
