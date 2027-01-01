import { expect, test, type Page } from "@playwright/test";
import content from "../content/tcf-canada.json" with { type: "json" };
import { checkAccessibility } from "./helpers/accessibility";
import { collectBodies, probe } from "./helpers/bodies";
import { attemptIdOf, finishLevelByApi, goToPart, ideas, startCheck } from "./helpers/check";
import { shiftBack } from "./helpers/database";
import { heading, hear, options, playButton, speedUpRecordings } from "./helpers/listening";
import { newEmail, onSecondDevice, signIn } from "./helpers/sign-in";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const parts = (page: Page) => page.getByRole("main").getByRole("listitem");
/** The way on from the overview: a button that begins a test, or a link into the one there is. */
const wayOn = (page: Page) => page.getByRole("main").locator(".btn");
const answerSaved = (page: Page) => page.waitForResponse((response) => response.url().endsWith("/answers") && response.status() === 204);

async function answer(page: Page, position: number) {
  const saved = answerSaved(page);
  await options(page).nth(position).check();
  await saved;
}
async function secondsLeft(page: Page): Promise<number> {
  const [, minutes, seconds] = /(\d+):(\d\d)/.exec(await page.getByRole("timer").innerText())!;
  return Number(minutes) * 60 + Number(seconds);
}

test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(({ page }) => speedUpRecordings(page));

test("the page lists four parts in order, with their times, and one button", async ({ page }) => {
  await signIn(page, newEmail(), "/start");
  await expect(page.getByRole("heading", { name: "Initial test" })).toBeVisible();
  await expect(page.getByText("Four parts, about 25 minutes. Stop after any part and carry on later, on any device.")).toBeVisible();
  await expect(parts(page)).toHaveText([
    /Listening.*About 5 minutes.*To do/,
    /Reading.*About 9 minutes.*To do/,
    /Writing.*About 8 minutes.*To do/,
    /Speaking.*About 3 minutes.*To do/,
  ]);
  await expect(wayOn(page)).toHaveText(["Start with listening"]);
  await wayOn(page).click();
  // Beginning the test starts no clock: that takes the part's own button.
  await expect(button(page, "Start listening")).toBeEnabled();
  await page.goto("/start");
  await expect(parts(page).first()).toContainText("To do");
  await wayOn(page).click();
  await button(page, "Start listening").click();
  await expect(heading(page, 1, 6)).toBeFocused();
  await page.goto("/start");
  await expect(parts(page).first()).toContainText("In progress");
  await expect(wayOn(page)).toHaveText(["Carry on with listening"]);
});

test("a visitor who isn't signed in signs in first and comes back, and is told why", async ({ page }) => {
  const why = page.getByText("The initial test needs a free account, because it saves your answers and texts between its four parts.");
  await page.goto("/start");
  await expect(page).toHaveURL("/sign-in?next=%2Fstart");
  await expect(why).toBeVisible();
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByRole("heading", { name: "Create an account" })).toBeVisible();
  await expect(why).toBeVisible();
  await page.goto("/sign-in?next=%2Fprogress");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(why).toHaveCount(0);
});

test("a later part's address goes back to /start, and a finished listening or reading part's goes to its result", async ({ page }) => {
  await signIn(page, newEmail(), "/start");
  const leadsTo = async (part: string, address: string) => {
    await page.goto(`/start/${part}`);
    await expect(page).toHaveURL(address);
  };
  // Before there is a test at all.
  await leadsTo("listening", "/start");
  await wayOn(page).click();
  await expect(page).toHaveURL("/start/listening");
  for (const part of ["reading", "writing", "speaking"]) await leadsTo(part, "/start");
  expect((await page.goto("/start/grammar"))!.status()).toBe(404);

  const listening = await finishLevelByApi(page, "L", 5);
  await leadsTo("listening", `/results/${listening.id}`);
  const reading = await finishLevelByApi(page, "R", 2);
  await leadsTo("reading", `/results/${reading.id}`);
  await leadsTo("speaking", "/start");
  await expect(wayOn(page)).toHaveText(["Go on to writing"]);
});

test("the result of a part gives a rough level and every explanation, and only once it is finished", async ({ page }) => {
  await startCheck(page);
  const id = await attemptIdOf(page, "listening");
  await button(page, "Start listening").click();
  await expect(heading(page, 1, 6)).toBeVisible();
  await page.goto(`/results/${id}`);
  await expect(page).toHaveURL("/start");

  await finishLevelByApi(page, "L", 4);
  await page.goto(`/results/${id}`);
  await expect(page.getByText("Initial test: listening")).toBeVisible();
  await expect(page.getByRole("heading", { name: "4 of 6" })).toBeVisible();
  await expect(page.getByText("Rough level: About NCLC 5 to 6")).toBeVisible();
  await expect(page.locator("details")).toHaveCount(6);
  await checkAccessibility(page, "listening result");
  await page.getByRole("link", { name: "Back to the initial test" }).click();
  await expect(wayOn(page)).toHaveText(["Go on to reading"]);
});

test("reading shows its text and question together, with no player", async ({ page }) => {
  const recordings: string[] = [];
  page.on("request", (request) => void (/\/audio\/|\/heard$/.test(request.url()) && recordings.push(request.url())));
  await startCheck(page);
  await goToPart(page, "reading");
  await button(page, "Start reading").click();
  await expect(heading(page, 1, 6)).toBeFocused();
  const { text, question } = content.reading.find(({ id }) => id === "r16")!;
  const shown = (await page.getByRole("main").innerText()).replaceAll("\u00a0", " ");
  expect(shown).toContain(text);
  expect(shown).toContain(question);
  await expect(options(page)).toHaveCount(4);
  await expect(playButton(page)).toHaveCount(0);
  await expect(page.locator("audio")).toHaveCount(0);
  expect(recordings).toEqual([]);
});

test("finishing listening leads to reading, and the finished part says done", async ({ page }) => {
  await startCheck(page);
  await button(page, "Start listening").click();
  for (let number = 1; number <= 6; number++) {
    await expect(heading(page, number, 6)).toBeVisible();
    await hear(page);
    await options(page).first().check();
    await button(page, number === 6 ? "Finish listening" : "Next").click();
  }
  await expect(page).toHaveURL("/start");
  await expect(parts(page).nth(0)).toContainText("Done");
  await expect(parts(page).nth(1)).toContainText("To do");
  await expect(page.getByText("ran out")).toHaveCount(0);
  await expect(wayOn(page)).toHaveText(["Go on to reading"]);
  await wayOn(page).click();
  await expect(button(page, "Start reading")).toBeEnabled();
  // The browser's back button doesn't open the finished part again.
  await page.goBack();
  await expect(wayOn(page)).toHaveText(["Go on to reading"]);
});

test("a reload in the middle of reading keeps the answer and the clock", async ({ page }) => {
  await startCheck(page);
  await goToPart(page, "reading");
  await button(page, "Start reading").click();
  await expect(heading(page, 1, 6)).toBeVisible();
  await button(page, "Next").click();
  await expect(heading(page, 2, 6)).toBeVisible();
  await answer(page, 2);
  const before = await secondsLeft(page);
  expect(before).toBeLessThanOrEqual(552);
  await expect.poll(() => secondsLeft(page)).toBeLessThan(before);
  await page.reload();
  await expect(heading(page, 2, 6)).toBeVisible();
  await expect(options(page).nth(2)).toBeChecked();
  expect(await secondsLeft(page)).toBeLessThan(before);
});

test("listening started on one device goes on at the same question on another", async ({ page, browser }) => {
  const email = newEmail();
  await startCheck(page, email);
  await button(page, "Start listening").click();
  await hear(page);
  await answer(page, 1);
  const moved = answerSaved(page);
  await button(page, "Next").click();
  await moved;
  const heard = page.waitForResponse((response) => response.url().endsWith("/heard") && response.ok());
  await hear(page);
  await heard;
  await answer(page, 3);

  const phone = await onSecondDevice(browser, page, "/start");
  const second = phone.context();
  await phone.getByRole("link", { name: "Carry on with listening" }).click();
  await expect(phone.getByRole("heading", { name: "Listening is still running" })).toBeVisible();
  await expect(phone.getByText("Question 2 of 6")).toBeVisible();
  await button(phone, "Resume the test").click();
  await expect(heading(phone, 2, 6)).toBeVisible();
  await expect(playButton(phone)).toHaveCount(0);
  await expect(options(phone).nth(3)).toBeChecked();
  await second.close();
});

test("a clock that ran out while away ends the part with the saved answers and opens the next", async ({ page }) => {
  await startCheck(page);
  const id = await attemptIdOf(page, "listening");
  await button(page, "Start listening").click();
  await hear(page);
  await answer(page, 2);
  await page.goto("/start");
  shiftBack(id, 400);
  const finished = page.waitForResponse((response) => response.url().endsWith("/finish"));
  await wayOn(page).click();
  const { review } = await (await finished).json();
  expect(review.map(({ chosen }: { chosen: number | null }) => chosen)).toEqual([2, null, null, null, null, null]);
  await expect(page).toHaveURL("/start?time=up");
  const note = page.getByText("The time for listening ran out");
  await expect(note).toBeVisible();
  await expect(parts(page).nth(0)).toContainText("Done");
  await expect(wayOn(page)).toHaveText(["Go on to reading"]);
  await checkAccessibility(page, "time up");
  // The address stays, but once reading runs the note is old news.
  await wayOn(page).click();
  await button(page, "Start reading").click();
  await expect(heading(page, 1, 6)).toBeVisible();
  await page.goto("/start?time=up");
  await expect(wayOn(page)).toHaveText(["Carry on with reading"]);
  await expect(note).toHaveCount(0);
});

test("a part finished on another device meanwhile leads back to the overview", async ({ page }) => {
  await startCheck(page);
  await finishLevelByApi(page, "L", 3);
  await button(page, "Start listening").click();
  await expect(page).toHaveURL("/start");
  await expect(wayOn(page)).toHaveText(["Go on to reading"]);
});

test("a start refused for too many tests, or lost on the way, is said plainly", async ({ page }) => {
  await startCheck(page);
  await page.route("**/api/attempts", (route) => route.fulfill({ status: 429, json: { error: "TOO_MANY_TESTS" } }));
  await button(page, "Start listening").click();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("You have started 20 tests in the last 24 hours");
  await page.unroute("**/api/attempts");
  // This one reaches the server, but its response is lost.
  await page.route("**/api/attempts", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await button(page, "Start listening").click();
  await expect(alert).toContainText("We couldn’t start the test");
  await page.unroute("**/api/attempts");
  await button(page, "Start listening").click();
  await expect(heading(page, 1, 6)).toBeVisible();
});

test("signed out before starting: signing in comes back to the part", async ({ page }) => {
  await startCheck(page);
  await page.context().clearCookies();
  await button(page, "Start listening").click();
  await expect(page.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/sign-in?next=%2Fstart%2Flistening");
});

test("no answer data appears in any response or page before a part is finished", async ({ page }) => {
  const received = collectBodies(page);
  /** An explanation's own words: what it quotes from a reading text may be seen. */
  const ownWords = (why: string) => probe(why.replace(/«[^»]*»/g, "\n"));
  const level = (ids: string) => (item: { id: string }) => ids.split(" ").includes(item.id);
  const listening = content.listening.filter(level("l16 l21 l22 l26 l27 l32"));
  const reading = content.reading.filter(level("r16 r20 r21 r26 r27 r32"));
  const listeningSecrets = listening.flatMap(({ why, script }) => [ownWords(why), ...script.map(({ text }) => probe(text))]);
  const readingSecrets = reading.map(({ why }) => ownWords(why));
  const expectNothing = async () => {
    const bodies = await received();
    // The one that brings the questions is among them.
    expect(bodies.map(({ request }) => request)).toContain("POST /api/attempts");
    for (const { request, text } of bodies) {
      expect(text, request).not.toMatch(/\\?"(answer|why|script|level|option_?order|correct|right|choice)\\?":/i);
      for (const secret of [...listeningSecrets, ...readingSecrets, ...ideas]) expect(text, request).not.toContain(secret);
    }
  };

  await startCheck(page);
  await button(page, "Start listening").click();
  await hear(page);
  await answer(page, 0);
  await page.reload();
  await expect(options(page)).toHaveCount(4);
  await expectNothing();

  const heard = await finishLevelByApi(page, "L", 3);
  await page.goto("/start/reading");
  await button(page, "Start reading").click();
  await answer(page, 0);
  await page.reload();
  await expect(options(page)).toHaveCount(4);
  await expectNothing();

  // The same search does find each of them once they may be seen. For the ideas, start-speaking.spec.ts shows it.
  const read = await finishLevelByApi(page, "R", 3);
  for (const [{ id }, secrets, explained] of [
    [heard, listeningSecrets, listening],
    [read, readingSecrets, reading],
  ] as const) {
    const json = await (await page.request.get(`/api/attempts/${id}`)).text();
    for (const secret of secrets) expect(json).toContain(secret);
    // Only the explanations: the page cuts a transcript up, to mark the words that they quote.
    await page.goto(`/results/${id}`);
    const html = await page.content();
    for (const { why } of explained) expect(html).toContain(ownWords(why));
  }
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("no accessibility violations on the overview, a part's first page and a reading question", async ({ page }) => {
      test.slow();
      await signIn(page, newEmail(), "/start");
      await expect(wayOn(page)).toBeVisible();
      await checkAccessibility(page, "overview");
      await wayOn(page).click();
      await expect(button(page, "Start listening")).toBeEnabled();
      await checkAccessibility(page, "before listening");
      await goToPart(page, "reading");
      await expect(button(page, "Start reading")).toBeEnabled();
      await checkAccessibility(page, "before reading");
      await button(page, "Start reading").click();
      await expect(options(page)).toHaveCount(4);
      await checkAccessibility(page, "reading question");
      await page.goto("/start");
      await expect(parts(page).nth(1)).toContainText("In progress");
      await checkAccessibility(page, "overview in the middle");
    });
  });
}
