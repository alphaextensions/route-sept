import { expect, test } from "@playwright/test";
import { checkAccessibility } from "./helpers/accessibility";
import { heading, hear, options, playButton, positionFor, speedUpRecordings } from "./helpers/listening";

test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(({ page }) => speedUpRecordings(page));

test("a visitor takes the listening test without an account and sees the result, and nothing is stored", async ({ page }) => {
  test.slow();
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/")) asked.push(pathname);
  });
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Take the listening test" }).click();
  await expect(page).toHaveURL("/practice/listening");
  await expect(page.getByRole("link", { name: "Sign in first to save your result" })).toHaveAttribute("href", "/sign-in?next=%2Fpractice%2Flistening");
  await checkAccessibility(page, "a visitor's start");
  const dealt = page.waitForResponse((response) => response.url().endsWith("/api/visitor-test"));
  await page.getByRole("button", { name: "Start the test" }).click();
  const { questions } = await (await dealt).json();

  for (let number = 1; number <= 12; number++) {
    await expect(heading(page, number)).toBeFocused();
    await hear(page);
    // The first answer is changed, and the last one counts.
    if (number === 1) await options(page).nth(positionFor(questions[0], "wrong")!).check();
    await options(page).nth(positionFor(questions[number - 1], number === 2 ? "wrong" : "right")!).check();
    if (number === 1) {
      await page.getByRole("button", { name: "Leave" }).click();
      await expect(page.getByRole("dialog")).toContainText("only while this page stays open");
      await page.getByRole("button", { name: "Leave the test" }).click();
      await expect(page.getByText("as long as this page stays open")).toBeVisible();
      await page.getByRole("button", { name: "Resume the test" }).click();
    }
    await page.getByRole("button", { name: number === 12 ? "See my result" : "Next" }).click();
  }
  await expect(page.getByRole("heading", { name: "11 of 12" })).toBeFocused();
  await expect(page).toHaveURL("/practice/listening");
  await expect(page.getByRole("main")).toContainText("This is an estimate, not an official score.");
  await expect(page.getByText("This result is not saved.")).toHaveText(
    "This result is not saved. Create a free account to save your next results and take the initial test across four skills.",
  );
  await expect(page.getByRole("link", { name: "Create a free account" })).toHaveAttribute("href", "/sign-up?next=%2Fstart");
  await page.getByRole("link", { name: "Start with question 2" }).or(page.getByRole("link", { name: "Question 2", exact: true })).first().click();
  await expect(page.locator("#question-2")).toContainText("Your answer");
  await checkAccessibility(page, "a visitor's result");

  expect(new Set(asked)).toEqual(new Set(["/api/visitor-test"]));
  expect(await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((key) => key.startsWith("route-sept")))).toEqual([]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Start the test" })).toBeVisible();
});

test("without an account, a recording that fails shows its text, a lost connection at the end is waited for, and the clock ends the test", async ({ page, context }) => {
  await page.clock.install();
  await page.route("**/audio/*", (route) => route.abort());
  await page.goto("/practice/listening");
  await page.getByRole("button", { name: "Start the test" }).click();
  await playButton(page).click();
  await expect(page.getByText("Bonjour monsieur, vous désirez ?")).toBeVisible();
  await options(page).first().check();
  await context.setOffline(true);
  await page.clock.fastForward("11:00");
  await expect(page.getByRole("heading", { name: "Time is up" })).toBeVisible();
  await expect(page.getByText("Your answers are only on this page.")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("Time is up.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Your result: [01] of 12$/ })).toBeFocused();
});

test("a visitor can't reach a saved test or result", async ({ page }) => {
  for (const address of ["/practice/listening?attempt=x", "/results/x", "/progress"]) {
    await page.goto(address);
    await expect(page).toHaveURL(/\/sign-in\?next=/);
  }
  expect((await page.request.post("/api/attempts", { data: {} })).status()).toBe(401);
});
