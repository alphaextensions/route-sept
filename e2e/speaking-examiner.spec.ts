import { expect, test, type Page } from "@playwright/test";
import { checkAccessibility } from "./helpers/accessibility";
import { button, expectExaminerInView, lessonFile, premiumLearner, spoken, useMicrophone as giveMicrophone, useVoices as giveVoices } from "./helpers/course";

const { steps } = lessonFile("x01-speaking");
const main = (page: Page) => page.getByRole("main");
const examiner = (page: Page) => page.locator("[data-examiner]");
const shown = (text: string) => text.replace(/ (?=[?!:;»])/g, "\u00a0");
const SCRIPT = "This examiner follows a script. It can’t hear you, and it doesn’t judge your answer.";

function task(number: 1 | 2 | 3) {
  const step = steps[number - 1];
  if (step.type !== "speak") throw new Error("Not a speaking task");
  return step;
}
/** Opens the paper on a clock that the test moves, and goes to this task. */
async function openTask(page: Page, number: 1 | 2 | 3, voices: string[]) {
  await giveMicrophone(page);
  await giveVoices(page, voices);
  await page.clock.install();
  await premiumLearner(page, "/learn/x01-speaking");
  await button(page, "Start the paper").press("Enter");
  for (let i = 1; i < number; i++) await button(page, "Skip this task").press("Enter");
  await expect(page.getByRole("heading", { name: `Task ${number} of 3` })).toBeFocused();
}

test.use({ viewport: { width: 390, height: 844 } });

test("in task 1 the examiner's questions share the one clock of 2 minutes", async ({ page }) => {
  await openTask(page, 1, ["fr-CA"]);
  const questions = task(1).questions!;
  await button(page, "Record").press("Enter");
  await expectExaminerInView(page, questions[0].text, "question 1");
  await expect(page.getByRole("timer")).toContainText(/2:00|1:5\d/);
  await page.clock.runFor(25_000);
  await expectExaminerInView(page, questions[1].text, "question 2");
  await page.clock.runFor(97_000);
  await expect(main(page)).toContainText("The 2 minutes are up.");
  await expect(main(page)).toContainText(SCRIPT);
});

test("in task 2 the examiner gives one short reply after each question, and never runs out", async ({ page }) => {
  await openTask(page, 2, ["fr-CA"]);
  const replies = task(2).replies!;
  await button(page, "Record").press("Enter");
  const ask = button(page, "I’ve asked my question");
  await expect(ask).toBeVisible();
  for (let i = 0; i < replies.length; i++) {
    await ask.press("Enter");
    await expect(examiner(page)).toContainText(shown(replies[i]));
    // Pressed again at once, it waits: the reply isn't over.
    await ask.press("Enter");
    await expect(examiner(page)).toContainText(shown(replies[i]));
    await page.clock.runFor(1_500);
    await expect(ask).toHaveAttribute("aria-disabled", "false");
  }
  expect(await spoken(page)).toEqual(replies);
  await checkAccessibility(page, "task 2 with its examiner");
  await ask.press("Enter");
  await expect(examiner(page)).toContainText("Ça dépend.");
  await button(page, "Stop").press("Enter");
  await expect(main(page)).toContainText(SCRIPT);
  await expect(examiner(page)).toHaveCount(0);
});

test("in task 3 the examiner cuts in at the set second, aloud and as text", async ({ page }) => {
  await openTask(page, 3, ["fr-CA"]);
  const [first, second] = task(3).interruptions!;
  await expect(main(page)).toContainText("The examiner cuts in 4 times");
  await button(page, "Record").press("Enter");
  await expect(page.getByRole("timer")).toBeVisible();
  await page.clock.runFor((first.at - 10) * 1_000);
  await expect(examiner(page)).toHaveCount(0);
  expect(await spoken(page)).toEqual([]);
  await page.clock.runFor(12_000);
  await expectExaminerInView(page, first.text, "the first question");
  expect((await spoken(page)).join(" ")).toBe(first.text);
  await expect(page.getByRole("timer")).toBeInViewport();
  await checkAccessibility(page, "task 3 with its examiner");
  await page.clock.runFor((second.at - first.at) * 1_000);
  await expectExaminerInView(page, second.text, "the second question");
  // The recording is kept as before.
  await button(page, "Stop").press("Enter");
  await expect(main(page)).toContainText(SCRIPT);
  await button(page, "Finish the paper").press("Enter");
  await expect(button(page, "Play my recording of task 3")).toBeVisible();
});

test("without a French voice the page says so before the paper, and the examiner's words are there to read", async ({ page }) => {
  await giveMicrophone(page);
  await giveVoices(page, ["en-US"]);
  await page.clock.install();
  await premiumLearner(page, "/learn/x01-speaking");
  await page.clock.runFor(3_000);
  await expect(page.getByRole("heading", { name: "No French voice found on this device" })).toHaveCount(1);
  await button(page, "Start the paper").click();
  await button(page, "Skip this task").click();
  await button(page, "Skip this task").click();
  const [first] = task(3).interruptions!;
  await button(page, "Record").click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.clock.runFor((first.at + 1) * 1_000);
  await expectExaminerInView(page, first.text, "the first question");
  await page.clock.runFor(3_000);
  await expect(examiner(page).getByRole("status")).toHaveText(shown(first.text));
});
