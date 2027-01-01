import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import outline from "../content/course/course.json" with { type: "json" };
import { finishCheck } from "./helpers/check";
import { button, finishLesson, lessonFile, passStep, place, useVoices } from "./helpers/course";
import { setStaff } from "./helpers/database";
import { newEmail, signIn } from "./helpers/sign-in";

const FREE = "m01-l1";
const PREMIUM = "m02-l1";
const DAY = 86_400_000;
const main = (page: Page) => page.getByRole("main");
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Your pages" }).getByRole("link", { name });

// The day after today is one that the server accepts, whatever the hour is where the tests run.
test.use({ viewport: { width: 390, height: 844 }, timezoneId: "UTC" });

test("a learner's way: the initial test, a free lesson, a request for premium, a premium lesson, and a review the next day", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const learner = newEmail();
  await useVoices(page, ["fr-CA"]);

  await test.step("a new learner signs in and lands on Today", async () => {
    await signIn(page, learner);
    await expect(page).toHaveURL("/today");
    await expect(main(page)).toContainText("Find your starting point");
    await main(page).getByRole("link", { name: "Take the initial test" }).click();
    await expect(page).toHaveURL("/start");
  });

  await test.step("they take the initial test to its result", async () => {
    await button(page, "Start with listening").click();
    await expect(button(page, "Start listening")).toBeEnabled();
    await finishCheck(page, { listening: 4, reading: 3 });
    await page.goto("/start");
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("Your result");
    await expect(main(page)).toContainText("Not scored");
  });

  await test.step("they do a whole free lesson of the course", async () => {
    await nav(page, "Course").click();
    await main(page).getByRole("link", { name: "Start", exact: true }).click();
    await expect(page).toHaveURL(`/learn/${FREE}`);
    await finishLesson(page, FREE);
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to the course" }).click();
    await expect(main(page)).toContainText(`1 of ${outline.modules.length * 5} done`);
  });

  await test.step("a premium lesson is locked, so they ask for access", async () => {
    await main(page).getByRole("heading", { name: outline.modules[1].title }).click();
    await main(page).getByRole("link", { name: outline.modules[1].lessons[0].title }).click();
    await expect(main(page)).toContainText("This lesson is part of premium.");
    await page.getByRole("link", { name: "See what premium adds" }).click();
    await page.getByLabel("Why would you like access? (optional)").fill("My exam is in May");
    await button(page, "Send my request").click();
    await expect(page.getByRole("heading", { name: "Your request is waiting" })).toBeFocused();
  });

  await test.step("a staff member accepts the request", async () => {
    const office = await (await browser.newContext()).newPage();
    const staff = newEmail();
    await signIn(office, staff, "/account");
    setStaff(staff);
    const request = office.getByRole("group", { name: `Answer ${learner}`, exact: true });
    // Those who have waited longest come first, so it may stand on a later page.
    for (let number = 1; ; number++) {
      await office.goto(`/admin/requests?page=${number}`);
      if (await request.isVisible()) break;
      await expect(office.getByRole("link", { name: "Next page" })).toBeVisible();
    }
    await request.getByRole("button", { name: "Accept" }).click();
    await expect(office.getByText("Request accepted.")).toBeVisible();
    await office.context().close();
  });

  await test.step("the premium lesson is open, and they finish a step", async () => {
    await page.goto(`/learn/${PREMIUM}`);
    const { steps } = lessonFile(PREMIUM);
    await expect(place(page, 1, steps.length)).toBeVisible();
    await passStep(page, steps[0]);
    await expect(place(page, 2, steps.length)).toBeVisible();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  });

  const { phrases } = lessonFile(FREE);
  await test.step("the next day Today offers the phrases of the lesson, and they review them", async () => {
    await page.clock.setFixedTime(Date.now() + DAY);
    await page.goto("/today");
    await expect(main(page)).toContainText(`Review ${phrases.length} phrases`);
    await main(page).getByRole("link", { name: "Start the review" }).click();
    for (const i of phrases.keys()) {
      await expect(main(page)).toContainText(`Phrase ${i + 1} of ${phrases.length}`);
      const english = (await main(page).textContent())!;
      const phrase = phrases.find(({ en }) => english.includes(en))!;
      await page.getByRole("textbox", { name: "In French" }).fill(phrase.fr);
      await button(page, "Check").click();
      await button(page, i < phrases.length - 1 ? "Next phrase" : "Finish the review").click();
    }
    await expect(main(page)).toContainText("Review done");
    await page.getByRole("link", { name: "Back to today" }).click();
    await expect(main(page)).toContainText("Carry on where you stopped");
    await expect(page.getByRole("link", { name: "Start the review" })).toHaveCount(0);
  });

  await test.step("the file with their data holds what they did", async () => {
    await page.goto("/account");
    const waiting = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download my data" }).click();
    const { account, data } = JSON.parse(readFileSync(await (await waiting).path(), "utf8"));
    expect(account.email).toBe(learner);
    const lessons = Object.fromEntries(data.lesson_progress.map((row: { lesson_id: string }) => [row.lesson_id, row]));
    expect(lessons[FREE].done_at).toBeTruthy();
    expect(lessons[PREMIUM]).toMatchObject({ step: 1, done_at: null });
    expect(data.review_cards).toHaveLength(phrases.length);
    expect(data.review_cards.every(({ stage }: { stage: number }) => stage === 1)).toBe(true);
    expect(data.access_requests[0].note).toBe("My exam is in May");
  });
});
