import { expect, test, type Page } from "@playwright/test";
import type { SpeakingInput } from "@/lib/checks/types";
import content from "../content/tcf-canada.json" with { type: "json" };
import { checkAccessibility } from "./helpers/accessibility";
import { probe } from "./helpers/bodies";
import { attemptIdOf, finishCheck, ideas, startCheck } from "./helpers/check";
import { deleteTexts, shiftBack } from "./helpers/database";
import { finishByApi, heading } from "./helpers/listening";
import { newEmail, onSecondDevice, signIn } from "./helpers/sign-in";

const task = content.writing.flatMap(({ tasks }) => tasks).find(({ id }) => id === "A1")!;
const SPOKEN: SpeakingInput = { skipped: false, i3: { seconds: 32, pauses: 3 }, t1: null };
const main = (page: Page) => page.getByRole("main");
const summary = (page: Page) => page.getByRole("region", { name: "Your initial test" });
const next = (page: Page) => page.getByRole("region", { name: "Your next step" });
const listening = (page: Page) => page.getByRole("region", { name: "Listening tests" });
const skills = ["Listening", "Reading", "Writing", "Speaking"] as const;
/** One skill's row. A tip inside it is a list item too, but has no heading. */
const row = (page: Page, skill: (typeof skills)[number]) =>
  summary(page).getByRole("listitem").filter({ has: page.getByRole("heading", { name: skill, exact: true }) });
const again = (page: Page) => page.getByRole("button", { name: "Take it again" });

test('a finished test shows four rows: two bands, two "Not scored" with tips', async ({ page, browser }) => {
  const email = newEmail();
  await startCheck(page, email);
  await finishCheck(page, { listening: 3, reading: 5 }, SPOKEN);

  const expectResult = async (page: Page) => {
    await expect(page.getByRole("heading", { name: "Your result", exact: true })).toBeVisible();
    await expect(summary(page).getByRole("heading", { level: 3 })).toHaveText([...skills]);
    await expect(summary(page)).toContainText("The goal is NCLC 7 in each skill");
    await expect(row(page, "Listening")).toContainText("Rough level: About NCLC 5 to 6");
    await expect(row(page, "Listening")).toContainText("3 of 6 right");
    await expect(row(page, "Reading")).toContainText("Rough level: About NCLC 7 or above");
    await expect(row(page, "Reading")).toContainText("5 of 6 right");
    for (const skill of ["Writing", "Speaking"] as const) {
      await expect(row(page, skill)).toContainText("Not scored");
      await expect(row(page, skill)).toContainText("Tips, not a score");
      await expect(row(page, skill)).not.toContainText(/NCLC|level|right/i);
      await expect(row(page, skill).locator("svg, img")).toHaveCount(0);
    }
    await expect(row(page, "Writing")).toContainText("2 words. The task asks for 60 to 120.");
    await expect(row(page, "Speaking")).toContainText("You spoke for about 32 of 45 seconds. About 3 pauses longer than 3 seconds.");
    await expect(row(page, "Speaking")).toContainText("There is no feedback for this one");
  };
  await page.goto("/start");
  await expectResult(page);
  await page.reload();
  await expectResult(page);

  const phone = await onSecondDevice(browser, page, "/start");
  const second = phone.context();
  await expectResult(phone);
  await second.close();
});

test('a skipped speaking part says "Skipped"', async ({ page }) => {
  await startCheck(page);
  await finishCheck(page, { listening: 0, reading: 0 });
  await page.goto("/start");
  await expect(row(page, "Speaking")).toContainText("Skipped");
  await expect(row(page, "Speaking")).not.toContainText(/Not scored|Tips/);
  await expect(row(page, "Listening")).toContainText("Rough level: Below NCLC 5");
  await expect(next(page)).toContainText("For writing, start with the tips above.");
});

test("a part read as text or left blank shows its score without a level, and no skill to begin with", async ({ page, browser }) => {
  await startCheck(page);
  const id = await attemptIdOf(page, "listening");
  await page.route("**/audio/*", (route) => route.abort());
  await page.getByRole("button", { name: "Start listening" }).click();
  await page.getByRole("button", { name: "Play the recording" }).click();
  await expect(page.getByText("Read the transcript instead.")).toBeVisible();
  await expect(page.getByText("This test then gives no listening level")).toBeVisible();
  await checkAccessibility(page, "a recording that failed");
  // The finish names no failed recording: the server knows by itself whose text it gave.
  await finishCheck(page, { listening: 6, reading: 0 });
  const expectResult = async (page: Page) => {
    await page.goto("/start");
    await expect(row(page, "Listening")).toContainText("Practice with text");
    await expect(row(page, "Listening")).toContainText("6 of 6 right");
    await expect(row(page, "Listening")).not.toContainText("NCLC");
    await expect(row(page, "Reading")).toContainText("Rough level: Below NCLC 5");
    await expect(next(page)).toContainText("This test can’t say which of listening and reading to work on first.");
    await page.goto(`/results/${id}`);
    await expect(page.getByText("Practice with text", { exact: true })).toBeVisible();
    await expect(main(page)).toContainText("1 of the 6 recordings didn’t play, so you got its text instead.");
    await expect(main(page)).not.toContainText("NCLC");
  };
  await expectResult(page);
  await checkAccessibility(page, "a listening part read as text");
  const phone = await onSecondDevice(browser, page, "/start");
  await expectResult(phone);
  await phone.context().close();
});

test("the lower skill is the next step, and equal results offer the 12-question listening test", async ({ page }) => {
  test.slow();
  await startCheck(page);
  let last = await finishCheck(page, { listening: 5, reading: 4 }, SPOKEN);
  await page.goto("/start");
  await expect(next(page)).toContainText("reading was the lower of listening and reading");
  await expect(next(page)).toContainText("For writing and speaking, start with the tips above.");
  await expect(next(page).getByRole("link", { name: "the reading explanations" })).toHaveAttribute("href", `/results/${last.reading.id}`);
  await expect(next(page).getByRole("link", { name: "Open the course" })).toHaveAttribute("href", "/learn");
  // The course follows it: the modules are named, and after module 1 the first of them comes next.
  await expect(next(page)).toContainText(/modules 3, 10 and \d+ teach it\. Start with module 1/);
  await page.goto("/today");
  await expect(main(page).getByRole("region", { name: "Give reading more of your time" })).toContainText(/modules 3, 10 and \d+ teach it\. They are part of premium\./);
  await page.goto("/start");

  for (const [right, reason] of [
    [{ listening: 2, reading: 5 }, "listening was the lower of listening and reading"],
    [{ listening: 4, reading: 4 }, "Listening and reading came out level"],
  ] as const) {
    await again(page).click();
    await expect(page).toHaveURL("/start/listening");
    last = await finishCheck(page, right);
    await page.goto("/start");
    await expect(next(page)).toContainText(reason);
    await expect(next(page).getByRole("link", { name: "the listening test" })).toHaveAttribute("href", "/practice/listening");
  }
});

test("each explanation opens from the result", async ({ page }) => {
  await startCheck(page);
  const { listening, reading } = await finishCheck(page, { listening: 3, reading: 5 }, SPOKEN);
  for (const [skill, address, heading] of [
    ["Listening", `/results/${listening.id}`, "3 of 6"],
    ["Reading", `/results/${reading.id}`, "5 of 6"],
    ["Writing", "/start/writing", "Your text"],
    ["Speaking", "/start/speaking", "Your speaking"],
  ] as const) {
    await page.goto("/start");
    await row(page, skill).getByRole("link").click();
    await expect(page).toHaveURL(address);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
});

test("taking it again warns that the questions are the same, starts at listening, and keeps the first result", async ({ page }) => {
  await startCheck(page);
  const first = await finishCheck(page, { listening: 3, reading: 5 }, SPOKEN);
  await page.goto("/start");
  await expect(again(page)).toHaveAccessibleDescription(
    "The questions are the same, and you may have seen the answers, so a second result is less reliable. Until you finish the new test, your levels, tips and explanations stay on your progress page. Once it starts, you can’t open your text any more: copy it first if you want to keep it.",
  );
  await again(page).click();
  await expect(page).toHaveURL("/start/listening");
  await expect(page.getByRole("button", { name: "Start listening" })).toBeEnabled();
  await page.goto("/start");
  await expect(page.getByRole("link", { name: "Start with listening" })).toBeVisible();
  await expect(summary(page)).toHaveCount(0);
  for (const part of ["writing", "speaking"]) {
    await page.goto(`/start/${part}`);
    await expect(page).toHaveURL("/start");
    const html = await page.content();
    for (const secret of [...task.modelAnswer.split("\n").filter(Boolean).map(probe), ...ideas]) expect(html).not.toContain(secret);
  }

  await page.goto("/progress");
  await expect(main(page)).toContainText("A new initial test is under way.");
  await expect(main(page)).not.toContainText("doesn’t wait");
  await expect(row(page, "Listening")).toContainText("3 of 6 right");
  await expect(row(page, "Reading").getByRole("link")).toHaveAttribute("href", `/results/${first.reading.id}`);
  await expect(row(page, "Writing")).toContainText("2 words. The task asks for 60 to 120.");
  await expect(row(page, "Writing")).toContainText("We didn’t find any linking words.");
  // Their pages belong to the new test now.
  for (const skill of ["Writing", "Speaking"] as const) await expect(row(page, skill).getByRole("link")).toHaveCount(0);
  await expect(main(page).getByRole("link", { name: "Carry on with the initial test" })).toHaveAttribute("href", "/start");

  await finishCheck(page, { listening: 6, reading: 6 });
  await page.reload();
  await expect(row(page, "Listening")).toContainText("6 of 6 right");
  await expect(main(page).getByRole("link", { name: "Carry on with the initial test" })).toHaveCount(0);
});

test("/progress shows the latest finished initial test above the listening results, not in them", async ({ page }) => {
  await startCheck(page);
  await page.goto("/progress");
  await expect(page.getByText("You haven’t finished a test yet.")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Carry on with the initial test" })).toBeVisible();

  await finishCheck(page, { listening: 3, reading: 5 }, SPOKEN);
  await page.reload();
  await expect(page.getByText("You haven’t finished a test yet.")).toHaveCount(0);
  await expect(row(page, "Listening")).toContainText("3 of 6 right");
  await expect(listening(page).getByRole("link", { name: "Take the listening test" })).toBeVisible();
  await expect(listening(page).getByRole("listitem")).toHaveCount(0);

  const { result } = await finishByApi(page, Array(12).fill("right"));
  await page.reload();
  await expect(listening(page).getByRole("listitem")).toHaveCount(1);
  await expect(listening(page).getByRole("listitem").getByRole("link")).toHaveAttribute("href", `/results/${result.id}`);
  await expect(page.getByText("Your listening level")).toHaveCount(0);
  const [above, below] = [await summary(page).boundingBox(), await listening(page).boundingBox()];
  expect(above!.y + above!.height).toBeLessThanOrEqual(below!.y);
  await main(page).getByRole("link", { name: "See your next step" }).click();
  await expect(page).toHaveURL("/start");
  await expect(next(page)).toBeVisible();
});

test("/progress says that the clock of a part under way doesn't wait", async ({ page }) => {
  await startCheck(page);
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(heading(page, 1, 6)).toBeVisible();
  await page.goto("/progress");
  await expect(main(page)).toContainText("Your initial test is under way. The clock for listening has started and doesn’t wait.");

  shiftBack(await attemptIdOf(page, "listening"), 3 * 24 * 60 * 60);
  await page.reload();
  await expect(main(page)).toContainText("Your initial test is under way. The time for listening is up: your saved answers count.");
  await expect(main(page)).not.toContainText("doesn’t wait");
  // As it says, the test then goes on with reading.
  await page.goto("/start/listening");
  await expect(main(page)).toContainText("The time for listening ran out");
  await expect(page.getByRole("link", { name: "Go on to reading" })).toBeVisible();
});

test('a deleted text says "Text deleted", and the test stays finished', async ({ page }) => {
  const email = newEmail();
  await startCheck(page, email);
  await finishCheck(page, { listening: 3, reading: 5 }, SPOKEN);
  deleteTexts(email);
  for (const address of ["/start", "/progress"]) {
    await page.goto(address);
    await expect(row(page, "Writing")).toContainText("Text deleted");
    await expect(row(page, "Writing")).not.toContainText(/Not scored|Tips|Nothing found/);
    await expect(row(page, "Writing").getByRole("link")).toHaveCount(0);
    await expect(row(page, "Speaking")).toContainText("Not scored");
  }
  // An old address leads back to the result.
  await page.goto("/start/writing");
  await expect(page).toHaveURL("/start");
  await expect(next(page)).toContainText("For speaking, start with the tips above.");
  await expect(again(page)).toBeVisible();
});

test("a learner with only listening results is offered the initial test", async ({ page }) => {
  await signIn(page, newEmail());
  await finishByApi(page, Array(12).fill("right"));
  await page.goto("/progress");
  await expect(main(page).getByRole("link", { name: "Take the initial test" })).toHaveAttribute("href", "/start");
});

test("another learner sees nothing of it", async ({ page, browser }) => {
  await startCheck(page);
  const { listening, reading } = await finishCheck(page, { listening: 3, reading: 5 }, SPOKEN, "Salut Zébulon");
  await page.goto("/start/writing");
  await expect(main(page)).toContainText("Zébulon");

  const context = await browser.newContext();
  const other = await context.newPage();
  await signIn(other, newEmail(), "/start");
  await expect(other.getByRole("button", { name: "Start with listening" })).toBeVisible();
  for (const address of ["/start", "/start/writing", "/start/speaking", "/progress"]) {
    await other.goto(address);
    await expect(summary(other)).toHaveCount(0);
    expect(await other.content()).not.toMatch(/Zébulon|3 of 6|5 of 6|32 of 45/);
  }
  for (const { id } of [listening, reading]) expect((await other.goto(`/results/${id}`))!.status()).toBe(404);
  await context.close();
});

test("the points that the writing task looks for are in none of its pages", async ({ page }) => {
  await startCheck(page);
  await finishCheck(page, { listening: 3, reading: 5 }, SPOKEN);
  for (const address of ["/start", "/progress", "/start/writing"]) {
    await page.goto(address);
    await expect(main(page)).toContainText("Tips, not a score");
    const html = await page.content();
    for (const point of task.mustCover) expect(html).not.toContain(probe(point));
  }
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test(`the result and /progress are accessible at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    test.slow();
    await page.setViewportSize(viewport);
    await startCheck(page);
    await finishCheck(page, { listening: 3, reading: 5 }, SPOKEN, "Salut Nora ! " + "Bien ".repeat(6));
    const expectAccessible = async (state: string) => {
      await expect(summary(page)).toBeVisible();
      await checkAccessibility(page, state);
      for (const control of await main(page).locator("a, button").all()) {
        const { width, height } = (await control.boundingBox())!;
        expect(Math.min(width, height), `${state}: ${await control.innerText()}`).toBeGreaterThanOrEqual(44);
      }
    };
    await page.goto("/start");
    await expectAccessible("result");
    await page.goto("/progress");
    await expectAccessible("progress without listening results");
    await finishByApi(page, Array(12).fill("right"));
    await page.goto("/start");
    await again(page).click();
    await expect(page).toHaveURL("/start/listening");
    await page.goto("/progress");
    await expectAccessible("progress with both, and a new test under way");
  });
}
