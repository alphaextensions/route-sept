import { expect, test } from "@playwright/test";
import { checkAccessibility } from "./helpers/accessibility";
import { heading, hear, options, playButton, positionFor, speedUpRecordings } from "./helpers/listening";
import { newEmail, signIn } from "./helpers/sign-in";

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
  await expect(page.getByRole("main")).toContainText("An estimate, not an official result.");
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
  await expect(page.getByText("This test then gives no listening level")).toBeVisible();
  await options(page).first().check();
  await context.setOffline(true);
  await page.clock.fastForward("11:00");
  await expect(page.getByRole("heading", { name: "Time is up" })).toBeVisible();
  await expect(page.getByText("Your answers are only on this page.")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("Time is up.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Your result: [01] of 12$/ })).toBeFocused();
  await expect(page.getByText("Practice with text", { exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("1 of the 12 recordings didn’t play, so you got its text instead.");
  await expect(page.getByRole("main")).toContainText("You answered 1 of 12 questions.");
  await expect(page.getByRole("main")).not.toContainText(/NCLC|Work on this next/);
  await checkAccessibility(page, "a visitor's result without a level");
});

test("a visitor can't reach a saved test or result", async ({ page }) => {
  for (const address of ["/practice/listening?attempt=x", "/results/x", "/progress"]) {
    await page.goto(address);
    await expect(page).toHaveURL(/\/sign-in\?next=/);
  }
  expect((await page.request.post("/api/attempts", { data: {} })).status()).toBe(401);
});

test("a learner whose session has ended is told that their results are still there, also after a reload", async ({ page, context }) => {
  const line = page.getByText("You are signed out. Results saved in your account are still there.");
  await page.goto("/practice/listening");
  await expect(page.getByRole("link", { name: "Sign in first to save your result" })).toBeVisible();
  await expect(line).toHaveCount(0);
  await signIn(page, newEmail(), "/practice/listening");
  await page.getByRole("button", { name: "Start the test" }).click();
  await expect(heading(page, 1)).toBeVisible();
  // The session goes; what else the browser knows stays.
  await context.clearCookies({ name: /^sb-/ });
  for (let load = 1; load <= 2; load++) {
    await page.reload();
    await expect(line).toBeVisible();
    await expect(page.getByRole("button", { name: "Start the test" })).toBeVisible();
  }
  await checkAccessibility(page, "a learner whose session has ended");
  await page.getByRole("main").getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/sign-in?next=%2Fpractice%2Flistening");
});

test("the line also shows when only the cookie says that there was a session", async ({ page, context }) => {
  await context.addCookies([{ name: "signed-in", value: "1", url: "http://localhost:3100" }]);
  await page.goto("/practice/listening");
  await expect(page.getByText("You are signed out. Results saved in your account are still there.")).toBeVisible();
});
