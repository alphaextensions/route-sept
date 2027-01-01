import { expect, test, type Page } from "@playwright/test";
import { checkAccessibility } from "./helpers/accessibility";
import { button, openStep, premiumLearner } from "./helpers/course";
import { textOf } from "./helpers/database";
import { newEmail, onSecondDevice, signIn } from "./helpers/sign-in";

test.use({ viewport: { width: 390, height: 844 } });

const FIRST = "Bonjour Clara,\nje habite au troisième étage et je organise un repas samedi. Donc venez. À bientôt, Samuel";
const SECOND = FIRST.replace("je habite", "j'habite").replace("Donc venez", "Donc venez avec un dessert");
const compared = (page: Page, before: number, after: number) => page.getByRole("region", { name: `Version ${before} and version ${after}` });
/** The list under one of its headings. */
const group = (page: Page, title: string) => page.getByRole("main").locator("div").filter({ has: page.getByRole("heading", { name: title, exact: true }) }).last();

test("in a lesson: write, see tips, write again with one fixed, and see it under Fixed, also after a reload", async ({ page }) => {
  const email = newEmail();
  await signIn(page, email, "/learn");
  await openStep(page, "m01-l3", "w1");
  await page.getByRole("textbox", { name: "Your text" }).fill(FIRST);
  await button(page, "I’m done writing").click();
  await expect(page.getByRole("region", { name: "Tips, not a score" })).toContainText("je habite");
  await page.getByRole("checkbox").first().check();

  await button(page, "Write it again").click();
  const box = page.getByRole("textbox", { name: "Your text, version 2" });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("");
  // Closed until the learner asks for it.
  const last = page.getByText("See version 1 and its tips");
  await expect(page.getByText(FIRST)).toBeHidden();
  await last.click();
  await expect(page.getByText(FIRST)).toBeVisible();
  await checkAccessibility(page, "writing a text again");
  await button(page, "Copy version 1 into the box").click();
  await expect(box).toHaveValue(FIRST);
  await box.fill(SECOND);
  await button(page, "I’m done writing").click();

  const result = compared(page, 1, 2);
  await expect(result).toContainText("18 words then, 20 now. The task asks for 60 to 120.");
  await expect(result).toContainText("1 of 5 ticked then, 0 now.");
  await expect(group(page, "Fixed")).toContainText("je habite");
  await expect(group(page, "Fixed")).not.toContainText("je organise");
  await expect(group(page, "Still there")).toContainText("je organise");
  await expect(result).toContainText("These checks catch only certain slips and don’t judge your text.");
  await result.getByText("See both versions").click();
  for (const text of [FIRST, SECOND]) await expect(result.getByText(text)).toBeVisible();
  await checkAccessibility(page, "two versions compared");

  await expect.poll(() => textOf(email, "m01-l3", "w1-v2")).toBe(SECOND);
  expect(textOf(email, "m01-l3", "w1")).toBe(FIRST);
  await page.reload();
  await expect(box).toHaveValue(SECOND);
  await button(page, "I’m done writing").click();
  await expect(compared(page, 1, 2)).toContainText("1 of 5 ticked then, 0 now.");

  // A third one is compared with the second. Left empty, it is no version.
  await button(page, "Write it again").click();
  await button(page, "Go back to version 2").click();
  await expect(compared(page, 1, 2)).toBeVisible();
  await button(page, "Write it again").click();
  await page.getByRole("textbox", { name: "Your text, version 3" }).fill(SECOND.replace("je organise", "j'organise"));
  await button(page, "I’m done writing").click();
  await expect(compared(page, 2, 3)).toBeVisible();
  await expect(group(page, "Fixed")).toContainText("je organise");
});

test("in a mock exam: the task is written again without a clock, the paper's text stays, and a new sitting empties both", async ({ page }) => {
  const email = await premiumLearner(page, "/learn/x01-writing");
  await button(page, "Start the paper").click();
  await page.getByRole("textbox", { name: "Your text" }).fill(FIRST);
  await button(page, "Task 3").click();
  await button(page, "Finish the paper").click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();

  await button(page, "Write it again").click();
  await expect(page.getByText("There is no clock this time.")).toBeVisible();
  const box = page.getByRole("textbox", { name: "Your text for task 1, version 2" });
  await expect(box).toBeFocused();
  await box.fill(SECOND);
  await checkAccessibility(page, "a task of a paper written again");
  await button(page, "I’m done with task 1").click();
  await expect(group(page, "Fixed")).toContainText("je habite");
  await expect(page.getByRole("heading", { name: "0 of 3 tasks done" })).toBeVisible();
  await checkAccessibility(page, "two versions of a task of a paper");
  await expect.poll(() => textOf(email, "x01-writing", "w1-v2")).toBe(SECOND);
  expect(textOf(email, "x01-writing", "w1")).toBe(FIRST);

  await page.reload();
  await expect(group(page, "Fixed")).toContainText("je habite");
  await button(page, "Take this paper again").click();
  await expect(page.getByText(/emptied when you start/)).toHaveCount(2);
  await checkAccessibility(page, "the start of a paper with two versions");
  await button(page, "Start the paper").click();
  await expect.poll(() => textOf(email, "x01-writing", "w1") + textOf(email, "x01-writing", "w1-v2")).toBe("");
});

test("a version written on another device after the last sitting never shows as one of a new sitting's text", async ({ page, browser }) => {
  const email = await premiumLearner(page, "/learn/x01-writing");
  const sit = async (text: string) => {
    await button(page, "Start the paper").click();
    await page.getByRole("textbox", { name: "Your text" }).fill(text);
    await button(page, "Task 3").click();
    await button(page, "Finish the paper").click();
    await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
    await expect.poll(() => textOf(email, "x01-writing", "w1")).toBe(text);
  };
  await sit(FIRST);
  await expect(page.getByText("Saving…")).toHaveCount(0);

  const phone = await onSecondDevice(browser, page, "/learn/x01-writing");
  await button(phone, "Write it again").click();
  await phone.getByRole("textbox", { name: "Your text for task 1, version 2" }).fill(SECOND);
  await button(phone, "I’m done with task 1").click();
  await expect.poll(() => textOf(email, "x01-writing", "w1-v2")).toBe(SECOND);
  await phone.context().close();

  // This page was made before that, and isn't loaded again.
  await button(page, "Take this paper again").click();
  await sit("Salut Samir, donc je viens demain.");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Task 1", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Task 1 Tips/ })).toBeVisible();
  await expect(page.getByText("Salut Samir, donc je viens demain.")).toBeVisible();
  await expect(compared(page, 1, 2)).toHaveCount(0);

  // Written again now, it is compared with the new text only.
  await button(page, "Write it again").click();
  await page.getByRole("textbox", { name: "Your text for task 1, version 2" }).fill("Salut Samir, donc je viens lundi.");
  await button(page, "I’m done with task 1").click();
  await expect.poll(() => textOf(email, "x01-writing", "w1-r2-v2")).toBe("Salut Samir, donc je viens lundi.");
  await button(page, "Take this paper again").click();
  await expect(page.getByText(/emptied when you start/)).toHaveCount(3);
  await button(page, "Start the paper").click();
  await expect.poll(() => ["w1", "w1-v2", "w1-r2-v2"].map((id) => textOf(email, "x01-writing", id)).join("")).toBe("");
});
