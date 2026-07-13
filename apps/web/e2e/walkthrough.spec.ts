import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * Task 4.2 verification: differentiation-001 against a mocked SSE route —
 * steps appear sequentially, badges flip in place, no console errors, axe
 * clean. The factory pipeline itself is unit-tested; this proves the page.
 */

const step = (id: string, lhs: string, rhs: string) => ({
  id,
  claim: {
    lhs: { latex: lhs, canonical: lhs },
    rhs: { latex: rhs, canonical: rhs },
    relation: "eq",
    context: [],
  },
  justification: { rule: "deriv.product_rule", cite: "Product rule (Boas §4.3)" },
  prose: "Differentiate the product term by term.",
  verification: { tier0Parsed: true, tier1Cas: "passed", tier2Lean: "pending" },
});

const s1 = step(
  "p-e2e-s1",
  "\\frac{d}{dx}(x^2 e^{3x})",
  "e^{3x}\\frac{d}{dx}x^2 + x^2\\frac{d}{dx}e^{3x}",
);
const s2 = step("p-e2e-s2", "e^{3x}\\cdot 2x + x^2\\cdot 3e^{3x}", "2xe^{3x} + 3x^2 e^{3x}");

const sse = (events: unknown[]) =>
  events
    .map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`)
    .join("");

const solvedBody = sse([
  { type: "step", step: s1 },
  { type: "badge", stepId: s1.id, tier2Lean: "certified" },
  { type: "step", step: s2 },
  { type: "badge", stepId: s2.id, tier2Lean: "unavailable" },
  {
    type: "final",
    chain: {
      problemId: "p-e2e",
      outcome: "solved",
      steps: [s1, s2],
      finalAnswer: { latex: "2xe^{3x} + 3x^2 e^{3x}", canonical: "2*x*exp(3*x) + 3*x**2*exp(3*x)" },
    },
  },
]);

test("streams a verified chain: steps in order, badges flip, no console errors", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  await page.route("**/api/solve", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: solvedBody }),
  );

  await page.goto("/walkthrough");
  await page.getByLabel("Your problem").fill("Differentiate x^2 * e^(3x) with respect to x.");
  await page.getByRole("button", { name: "Solve and verify" }).click();

  const steps = page.getByLabel("Verified steps").getByRole("listitem");
  await expect(steps).toHaveCount(2);

  // sequential order preserved in the DOM
  await expect(steps.nth(0)).toContainText("Product rule");
  await expect(steps.nth(1)).toContainText("2xe");

  // badge ladder: step 1 flipped to ✓✓, step 2 settled at ✓
  await expect(steps.nth(0).getByText("✓✓ Lean-certified")).toBeVisible();
  await expect(steps.nth(1).getByText("✓ CAS-verified")).toBeVisible();

  await expect(page.getByText("Answer")).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("refusal renders as guidance listing supported classes", async ({ page }) => {
  await page.route("**/api/solve", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: sse([
        {
          type: "refusal",
          chain: {
            problemId: "p-word",
            outcome: "refused",
            refusalReason: "This is a word problem, which I can't machine-verify yet.",
            steps: [],
          },
        },
      ]),
    }),
  );

  await page.goto("/walkthrough");
  await page.getByLabel("Your problem").fill("A train leaves Boston at 60 mph...");
  await page.getByRole("button", { name: "Solve and verify" }).click();

  await expect(page.getByText("This one we won't fake.")).toBeVisible();
  await expect(page.getByText("Differentiation and integration")).toBeVisible();
  // guidance, not an error state: the refusal lives in a note, not an alert
  await expect(page.getByRole("note", { name: "Not supported yet" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "fake" })).toHaveCount(0);
});

test("walkthrough page passes axe", async ({ page }) => {
  await page.goto("/walkthrough");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
