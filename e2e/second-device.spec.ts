import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { AttemptResult, AttemptView } from "@/lib/attempts/types";
import { checkAccessibility } from "./helpers/accessibility";
import { finishByApi, heading, hear, options, positionFor, speedUpRecordings, type Outcome } from "./helpers/listening";
import { newEmail, signIn } from "./helpers/sign-in";

/** 7 right, 4 wrong and 1 blank. */
const MIXED: Outcome[] = [
  ...(["right", "right", "wrong", "right", "blank", "right"] as const),
  ...(["wrong", "right", "right", "wrong", "right", "wrong"] as const),
];
const all = (outcome: Outcome) => Array<Outcome>(12).fill(outcome);

const items = (page: Page) => page.locator("details");
const tests = (page: Page) => page.getByRole("main").getByRole("listitem");

/** Every question is there, with its options in the order shown in the test and the marks on the right ones. */
async function expectReview(page: Page, shown: AttemptView["questions"], result: AttemptResult) {
  await expect(items(page)).toHaveCount(12);
  for (const [i, { question, options, chosen, right, why, script }] of result.review.entries()) {
    expect(options).toEqual(shown[i].options);
    const item = items(page).nth(i);
    const summary = item.locator("summary");
    await expect(summary).toContainText(chosen === null ? "No answer" : chosen === right ? "Right" : "Wrong");
    await expect(summary).toContainText(`${i + 1}.`);
    await expect(summary.getByText(question)).toHaveAttribute("lang", "fr");
    await summary.click();
    const rows = item.getByRole("listitem");
    await expect(rows).toHaveCount(4);
    for (const [position, text] of options.entries()) {
      const row = rows.nth(position);
      await expect(row.getByText(text, { exact: true })).toHaveAttribute("lang", "fr");
      await expect(row.getByText("Right answer")).toHaveCount(position === right ? 1 : 0);
      await expect(row.getByText("Your answer")).toHaveCount(position === chosen ? 1 : 0);
    }
    await expect(item.getByText("You left this question blank.")).toHaveCount(chosen === null ? 1 : 0);
    await expect(item).toContainText(why);
    const transcript = item.getByText(script.split("\n")[0]);
    await expect(transcript).toHaveAttribute("lang", "fr");
    expect((await transcript.innerText()).replaceAll("\u00a0", " ")).toBe(script);
  }
}

test("a result finished in one browser appears in /progress in a second browser signed in with the same email", async ({
  page,
  browser,
}) => {
  test.slow();
  const email = newEmail();
  await speedUpRecordings(page);
  await signIn(page, email, "/practice/listening");
  const started = page.waitForResponse((response) => response.url().endsWith("/api/attempts"));
  await page.getByRole("button", { name: "Start the test" }).click();
  const { questions }: AttemptView = await (await started).json();
  const finished = page.waitForResponse((response) => response.url().endsWith("/finish"));
  for (const [i, outcome] of MIXED.entries()) {
    await expect(heading(page, i + 1)).toBeVisible();
    await hear(page);
    const position = positionFor(questions[i], outcome);
    if (position !== null) await options(page).nth(position).check();
    await page.getByRole("button", { name: i === 11 ? "See my result" : "Next" }).click();
  }
  const result: AttemptResult = await (await finished).json();
  await expect(page).toHaveURL(`/results/${result.id}`);

  const second = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const phone = await second.newPage();
  await signIn(phone, email);
  await expect(phone).toHaveURL("/progress");
  await expect(tests(phone)).toHaveCount(1);
  await expect(tests(phone)).toContainText("7 of 12");
  await tests(phone).getByRole("link").click();
  await expect(phone).toHaveURL(`/results/${result.id}`);
  await expect(phone.getByRole("heading", { name: "7 of 12" })).toBeVisible();
  await expectReview(phone, questions, result);
  await second.close();
});

test('the result says "estimate" and lists all 12 questions with the options in the order shown', async ({ page }) => {
  await signIn(page, newEmail());
  const { result, shown } = await finishByApi(page, MIXED);
  await page.goto(`/results/${result.id}`);
  await expect(page.getByRole("heading", { name: "7 of 12" })).toBeVisible();
  await expect(page.getByText(`Roughly NCLC ${result.nclc}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("estimate");
  await expect(page.getByRole("main")).toContainText("Twelve questions give only a hint");
  await expectReview(page, shown, result);

  // The mistakes can be reached from the top.
  const mistakes = page.getByRole("navigation", { name: "Questions to look at again" }).getByRole("link");
  await expect(mistakes).toHaveText(["3", "5", "7", "10", "12"]);
  await mistakes.nth(3).click();
  await expect(items(page).nth(9)).toBeInViewport();
});

test("the lowest and the highest result name their level in words", async ({ page }) => {
  await signIn(page, newEmail());
  for (const [outcome, count, level] of [["blank", 0, "Below NCLC 4"], ["right", 12, "NCLC 10 or higher"]] as const) {
    const { id } = (await finishByApi(page, all(outcome))).result;
    await page.goto(`/results/${id}`);
    await expect(page.getByRole("heading", { name: `${count} of 12` })).toBeVisible();
    await expect(page.getByText(level, { exact: true })).toBeVisible();
  }
  await expect(page.getByRole("navigation", { name: "Questions to look at again" })).toHaveCount(0);
});

test("a different learner opening that result address gets a 404", async ({ page, browser }) => {
  await signIn(page, newEmail());
  const { id, review } = (await finishByApi(page, MIXED)).result;
  expect((await page.goto(`/results/${id}`))!.status()).toBe(200);
  const context = await browser.newContext();
  const other = await context.newPage();
  await signIn(other, newEmail());
  for (const target of [id, randomUUID()]) {
    const response = (await other.goto(`/results/${target}`))!;
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toContain(review[0].question);
    await expect(other.getByRole("heading", { name: "We couldn’t find that page" })).toBeVisible();
  }
  await context.close();
});

test("the questions open by keyboard, without JavaScript", async ({ page, browser }) => {
  await signIn(page, newEmail());
  const { id, review } = (await finishByApi(page, MIXED)).result;
  const context = await browser.newContext({ javaScriptEnabled: false, storageState: await page.context().storageState() });
  const plain = await context.newPage();
  await plain.goto(`/results/${id}`);
  const third = items(plain).nth(2);
  await expect(third.getByText("Your answer")).toBeHidden();
  await third.locator("summary").press("Enter");
  await expect(third.getByText("Your answer")).toBeVisible();
  await expect(third).toContainText(review[2].why);
  await context.close();
});

test("/progress lists finished tests newest first, and is friendly when there are none", async ({ page, browser }) => {
  await signIn(page, newEmail());
  await expect(page.getByText("You haven’t finished a test yet.")).toBeVisible();
  await expect(tests(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Take the listening test" })).toHaveAttribute("href", "/practice/listening");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  const results: AttemptResult[] = [];
  for (const outcomes of [all("blank"), MIXED, all("right")]) results.unshift((await finishByApi(page, outcomes)).result);
  await page.goto("/progress");
  await expect(tests(page)).toHaveCount(3);
  for (const [i, { id, correct }] of results.entries()) {
    await expect(tests(page).nth(i)).toContainText(`${correct} of 12`);
    await expect(tests(page).nth(i).getByRole("link")).toHaveAttribute("href", `/results/${id}`);
  }
  await expect(tests(page).first()).toContainText("NCLC 10 or higher");
  await expect(tests(page).last()).toContainText("Below NCLC 4");
  await expect(page.getByRole("main")).toContainText("estimate");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  // The date is the learner's own, or says that it is UTC until the browser can tell.
  const storageState = await page.context().storageState();
  for (const [javaScriptEnabled, timeZone] of [[true, "Asia/Tokyo"], [true, "America/Vancouver"], [false, "UTC"]] as const) {
    const context = await browser.newContext({ javaScriptEnabled, storageState, timezoneId: timeZone });
    const there = await context.newPage();
    const errors: string[] = [];
    there.on("console", (message) => void (message.type() === "error" && errors.push(message.text())));
    there.on("pageerror", (error) => void errors.push(error.message));
    await there.goto("/progress");
    const day = new Intl.DateTimeFormat("en-CA", { dateStyle: "long", timeZone }).format(new Date(results[0].finishedAt));
    const time = tests(there).first().locator("time");
    await expect(time).toContainText(day);
    await (javaScriptEnabled ? expect(time).not.toContainText("UTC") : expect(time).toContainText("UTC"));
    expect(errors).toEqual([]);
    await context.close();
  }
});

test("search engines are kept out of every page", async ({ page }) => {
  const robots = await page.request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toMatch(/^User-Agent: \*\nDisallow: \/\s*$/i);
  for (const path of ["/", "/sign-in", "/auth/callback"]) {
    await page.goto(path);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  }
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test(`results and progress are accessible at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await signIn(page, newEmail());
    const { id } = (await finishByApi(page, MIXED)).result;
    await page.goto("/progress");
    await checkAccessibility(page, "progress with a test");
    await page.goto(`/results/${id}`);
    await expect(items(page)).toHaveCount(12);
    for (const summary of await page.locator("summary").all()) await summary.click();
    await checkAccessibility(page, "result, all open");
    const controls = page.getByRole("main").locator("a, summary");
    for (const control of await controls.all()) {
      const { width, height } = (await control.boundingBox())!;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
  });
}
