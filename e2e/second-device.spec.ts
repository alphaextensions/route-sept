import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { AttemptResult, AttemptView } from "@/lib/attempts/types";
import { checkAccessibility } from "./helpers/accessibility";
import { finishByApi, heading, hear, options, positionFor, skipTo, speedUpRecordings, type Outcome } from "./helpers/listening";
import { copyResult, shiftBack } from "./helpers/database";
import { askForLink, emailedLink, newEmail, onSecondDevice, openLink, signIn } from "./helpers/sign-in";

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
  // From the front door, without knowing any address.
  await phone.goto("/");
  await phone.getByRole("banner").getByRole("link", { name: "Your progress" }).click();
  await askForLink(phone, email);
  await openLink(phone, await emailedLink(phone, email));
  await expect(phone.getByRole("heading", { name: "Your progress" })).toBeVisible();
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
  await expect(page.getByRole("main")).toContainText("Harder questions count for more");
  await expect(page.getByRole("link", { name: "Take the same test again" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("a repeat will look better than your real level");
  await expectReview(page, shown, result);

  // The mistakes can be reached from the top.
  const mistakes = page.getByRole("navigation", { name: "Questions to look at again" }).getByRole("link");
  await expect(mistakes).toHaveText([3, 5, 7, 10, 12].map((number) => `Question ${number}`));
  await expect(page.getByRole("link", { name: "Question 10", exact: true })).toHaveAttribute("href", "#question-10");
  await page.reload();
  await page.getByRole("link", { name: "Question 10", exact: true }).click();
  await expect(items(page).nth(9)).toHaveAttribute("open");
  await expect(items(page).nth(9)).toBeInViewport();
});

test("the result says what to work on next, and its recordings can be played again", async ({ page }) => {
  await signIn(page, newEmail());
  const { id } = (await finishByApi(page, MIXED)).result;
  await page.goto(`/results/${id}`);
  // 2 of 4 at B2 is the easiest kind with more than a third missed.
  await expect(page.getByRole("heading", { name: "Work on this next: news and opinions" })).toBeVisible();
  await expect(page.getByText("You got 2 of 4 right at B2.")).toBeVisible();
  await page.getByRole("link", { name: "Start with question 7" }).click();
  await expect(items(page).nth(6)).toBeInViewport();
  await expect(items(page).nth(6).locator("mark").first()).toBeVisible();

  const playing = (audio: Locator) => audio.evaluate((element: HTMLAudioElement) => !element.paused);
  const seven = page.getByLabel("Recording of question 7");
  await seven.evaluate((element: HTMLAudioElement) => element.play());
  await expect.poll(() => seven.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(0);

  // One recording at a time, and none from a closed question.
  await page.getByRole("link", { name: "Question 10", exact: true }).click();
  const ten = page.getByLabel("Recording of question 10");
  await ten.evaluate((element: HTMLAudioElement) => element.play());
  await expect.poll(() => playing(seven)).toBe(false);
  expect(await playing(ten)).toBe(true);
  await items(page).nth(9).locator("summary").click();
  await expect.poll(() => playing(ten)).toBe(false);
});

test("the level chart appears from the second result on", async ({ page }) => {
  await signIn(page, newEmail());
  await finishByApi(page, MIXED);
  await page.goto("/progress");
  await expect(tests(page)).toHaveCount(1);
  await expect(page.getByText("Your listening level")).toHaveCount(0);
  await finishByApi(page, all("right"));
  await page.reload();
  await expect(page.getByText("Your listening level")).toBeVisible();
  await expect(page.locator("figure [title]")).toHaveCount(2);
});

test("the lowest and the highest result name their level in words, and a blank one says that there is none", async ({ page }) => {
  await signIn(page, newEmail());
  for (const [outcome, count, level] of [["blank", 0, "Too few answers for a level"], ["wrong", 0, "Below NCLC 4"], ["right", 12, "NCLC 10 or higher"]] as const) {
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
  await signIn(page, newEmail(), "/progress");
  await expect(page.getByText("You haven’t finished a test yet.")).toBeVisible();
  await expect(tests(page)).toHaveCount(0);
  const offers = page.getByRole("main").getByRole("link");
  await expect(offers).toHaveText(["Take the initial test", "Take the listening test"]);
  await expect(offers.nth(0)).toHaveAttribute("href", "/start");
  await expect(offers.nth(1)).toHaveAttribute("href", "/practice/listening");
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
  await expect(tests(page).last()).toContainText("Too few answers for a level");
  for (const text of ["estimate", "Harder questions count for more", "a repeat will look better than your real level"]) {
    await expect(page.getByRole("main")).toContainText(text);
  }
  await expect(page.getByRole("link", { name: "Take the same test again" })).toBeVisible();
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

test("/progress shows 20 results at a time, and after 20 tests in a day a new one has to wait", async ({ page }) => {
  await signIn(page, newEmail());
  const { result } = await finishByApi(page, all("right"));
  copyResult(result.id, 24);
  await page.goto("/progress");
  await expect(tests(page)).toHaveCount(20);
  await expect(page.getByRole("link", { name: "Newer results" })).toHaveCount(0);
  await page.getByRole("link", { name: "Older results" }).click();
  await expect(page).toHaveURL("/progress?page=2");
  await expect(tests(page)).toHaveCount(5);
  await checkAccessibility(page, "older results");
  await expect(page.getByRole("link", { name: "Older results" })).toHaveCount(0);
  await page.getByRole("link", { name: "Newer results" }).click();
  await expect(page).toHaveURL("/progress");
  await expect(tests(page)).toHaveCount(20);
  for (const beyond of ["99", "0", "-1", "x"]) {
    await page.goto(`/progress?page=${beyond}`);
    await expect(tests(page)).toHaveCount(20);
  }

  await page.goto("/practice/listening");
  await page.getByRole("button", { name: "Start the test" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("You have started 20 tests in the last 24 hours");
  await expect(page.getByRole("button", { name: "Start the test" })).toBeEnabled();
});

test("search engines are kept out of every page", async ({ page }) => {
  const robots = await page.request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toMatch(/^User-Agent: \*\nDisallow: \/\s*$/i);
  for (const path of ["/", "/sign-in", "/auth/callback"]) {
    await page.goto(path);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  }
  // Without a token that page leads on to another, and leaves none of its own title and tags there.
  await expect(page).toHaveURL(/\/sign-in\?expired=1/);
  await expect(page).toHaveTitle("This link did not work · Route Sept");
  await expect(page.locator("head title")).toHaveCount(1);
  await expect(page.locator('meta[name="robots"]')).toHaveCount(1);
});

test("the front page and the header lead to saved results", async ({ page }) => {
  await signIn(page, newEmail());
  await page.goto("/");
  const links = page.getByRole("link", { name: "Your progress" });
  await expect(links).toHaveCount(2);
  await page.getByRole("main").getByRole("link", { name: "Your progress" }).click();
  await expect(page).toHaveURL("/progress");
  await page.goto("/practice/listening");
  await page.getByRole("button", { name: "Start the test" }).click();
  await expect(heading(page, 1)).toBeVisible();
  await expect(links).toBeHidden();
});

const DAY = 24 * 60 * 60;
const FINAL = "This is final: answers that haven’t been sent, from this device or another, won’t count.";
const scoreNow = (page: Page) => page.getByRole("button", { name: "Score it now" });
const openTest = (page: Page) => page.getByRole("link", { name: "Open the listening test" });

/** Makes a test an hour older, with the answers this browser still holds. */
async function anHourAgo(page: Page, id: string) {
  shiftBack(id, 3600);
  await page.evaluate((id) => {
    const key = Object.keys(localStorage).find((name) => name.endsWith(`:answers:${id}`))!;
    const stored: Record<string, { answer: { answeredAt: string } }> = JSON.parse(localStorage.getItem(key)!);
    for (const { answer } of Object.values(stored)) {
      answer.answeredAt = new Date(Date.parse(answer.answeredAt) - 3_600_000).toISOString();
    }
    localStorage.setItem(key, JSON.stringify(stored));
  }, id);
}

/** Presses the start button and gives the attempt. */
async function begin(page: Page): Promise<AttemptView> {
  const started = page.waitForResponse((response) => response.url().endsWith("/api/attempts"));
  await page.getByRole("button", { name: "Start the test" }).click();
  return (await started).json();
}

test("answers left on this device when time ran out offline are sent, not scored away", async ({ page, context }) => {
  // Notes any "Score it now" that shows up, however briefly.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if ([...document.querySelectorAll("button")].some((button) => button.textContent === "Score it now")) {
        (window as unknown as { flashed: boolean }).flashed = true;
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.clock.install();
  await speedUpRecordings(page);
  await signIn(page, newEmail(), "/practice/listening");
  const { id, questions } = await begin(page);
  await skipTo(page, 12);
  await hear(page);
  await context.setOffline(true);
  await options(page).nth(positionFor(questions[11], "right")!).check();
  await page.clock.fastForward("11:00");
  await expect(page.getByRole("heading", { name: "Time is up" })).toBeVisible();
  await expect(page.getByText("Your answers are safe on this device.").first()).toBeVisible();
  // The connection is good enough again to leave, but the answers still don't get through.
  await page.route("**/api/**", (route) => route.abort());
  await context.setOffline(false);
  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(page.getByRole("heading", { name: "Your road toward NCLC 7" })).toBeVisible();
  await page.unrouteAll();
  await anHourAgo(page, id);

  await page.getByRole("banner").getByRole("link", { name: "Your progress" }).click();
  await expect(page).toHaveURL("/progress");
  await expect(tests(page)).toContainText("Time is up, not scored yet");
  await expect(openTest(page)).toBeVisible();
  await page.reload();
  await expect(openTest(page)).toBeVisible();
  await expect(scoreNow(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { flashed?: boolean }).flashed)).toBeUndefined();
  await openTest(page).click();
  await expect(page).toHaveURL(new RegExp(`/results/${id}`));
  await expect(page.getByRole("heading", { name: "1 of 12" })).toBeVisible();
  await expect(items(page).nth(11).locator("summary")).toContainText("Right");
});

test("a test this device no longer remembers is still sent when its answers are here, beside a running one", async ({ page }) => {
  await speedUpRecordings(page);
  await signIn(page, newEmail(), "/practice/listening");
  const old = await begin(page);
  await hear(page);
  await page.route("**/answers", (route) => route.abort());
  await options(page).nth(positionFor(old.questions[0], "right")!).check();
  await expect(page.getByText("No connection right now.").first()).toBeVisible();
  await page.evaluate(() => {
    localStorage.removeItem(Object.keys(localStorage).find((key) => key.endsWith(":attempt"))!);
    sessionStorage.clear();
  });
  await page.goto("/practice/listening");
  const running = await begin(page);
  await expect(heading(page, 1)).toBeVisible();
  await page.unrouteAll();
  await anHourAgo(page, old.id);

  await page.goto("/progress");
  await expect(tests(page)).toHaveCount(2);
  await expect(openTest(page)).toHaveCount(2);
  await expect(scoreNow(page)).toHaveCount(0);
  await tests(page).filter({ hasText: "Time is up" }).getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/results/${old.id}`));
  await expect(page.getByRole("heading", { name: "1 of 12" })).toBeVisible();

  await page.goto("/progress");
  await tests(page).filter({ hasText: "Still running" }).getByRole("link").click();
  await expect(heading(page, 1).or(page.getByRole("button", { name: "Resume the test" }))).toBeVisible();
  expect(await page.evaluate((id) => Object.values(localStorage).includes(id), running.id)).toBe(true);
});

test("without JavaScript a waiting test can be scored, with the full warning", async ({ page, browser }) => {
  await signIn(page, newEmail(), "/practice/listening");
  const { id } = await begin(page);
  shiftBack(id, 3600);
  const context = await browser.newContext({ javaScriptEnabled: false, storageState: await page.context().storageState() });
  const plain = await context.newPage();
  await plain.goto("/progress");
  // What is on screen: the plain text match skips everything in <noscript>.
  await expect(tests(plain)).toContainText(FINAL, { useInnerText: true });
  await expect(openTest(plain)).toBeVisible();
  await scoreNow(plain).click();
  await expect(plain.getByRole("heading", { name: "0 of 12" })).toBeVisible();
  await context.close();
});

test("a test whose time ran out elsewhere can be scored on a second device, and the first one finds the result", async ({
  page,
  browser,
}) => {
  const email = newEmail();
  await speedUpRecordings(page);
  await signIn(page, email, "/practice/listening");
  const started = page.waitForResponse((response) => response.url().endsWith("/api/attempts"));
  await page.getByRole("button", { name: "Start the test" }).click();
  const { id, questions }: AttemptView = await (await started).json();
  await hear(page);
  const saved = page.waitForResponse((response) => response.url().endsWith("/answers") && response.status() === 204);
  await options(page).nth(positionFor(questions[0], "right")!).check();
  await saved;
  await page.goto("/");

  const phone = await onSecondDevice(browser, page, "/progress", { viewport: { width: 390, height: 844 } });
  const context = phone.context();
  await expect(tests(phone)).toContainText("Still running");
  await expect(phone.getByRole("button", { name: "Score it now" })).toHaveCount(0);
  await phone.goto(`/results/${id}`);
  await expect(phone).toHaveURL("/practice/listening");

  shiftBack(id, 3600);
  await phone.goto(`/results/${id}`);
  await expect(phone).toHaveURL("/progress");
  await expect(tests(phone)).toContainText("Answers may still be on the device you used");
  await expect(tests(phone)).toContainText(FINAL);
  await expect(phone.getByRole("link", { name: "Open the listening test" })).toHaveCount(0);
  await checkAccessibility(phone, "progress with a waiting test");
  await phone.getByRole("button", { name: "Score it now" }).click();
  await expect(phone).toHaveURL(`/results/${id}?time=up`);
  await expect(phone.getByRole("heading", { name: "1 of 12" })).toBeVisible();
  await context.close();

  await page.getByRole("link", { name: "Listening test" }).click();
  await expect(page).toHaveURL(`/results/${id}`);
});

test("a test more than a day past its time is scored when /progress is opened", async ({ page }) => {
  await signIn(page, newEmail(), "/practice/listening");
  const started = page.waitForResponse((response) => response.url().endsWith("/api/attempts"));
  await page.getByRole("button", { name: "Start the test" }).click();
  const { id } = await (await started).json();
  await page.goto("/");
  shiftBack(id, DAY + 3600);
  await page.goto("/progress");
  await expect(tests(page)).toHaveCount(1);
  await expect(tests(page)).toContainText("0 of 12");
  await expect(tests(page).getByRole("link")).toHaveAttribute("href", `/results/${id}`);
});

test("no other site can show a page in a frame, and types are never guessed", async ({ page }) => {
  for (const path of ["/", "/sign-in", "/sign-up", "/forgot-password", "/auth/callback?token_hash=x&type=email", "/nowhere", "/api/attempts/x"]) {
    const headers = (await page.request.get(path)).headers();
    expect(headers["content-security-policy"], path).toMatch(/script-src 'self' 'nonce-[\w+/=]+' 'strict-dynamic';.*frame-ancestors 'none'/);
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    if (path.startsWith("/auth/")) expect(headers["referrer-policy"]).toBe("same-origin");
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
