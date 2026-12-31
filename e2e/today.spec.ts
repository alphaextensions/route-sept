import { expect, test, type Page } from "@playwright/test";
import { localDay } from "@/components/course/api";
import { isMarked } from "@/content/course/steps";
import { addDays } from "@/lib/course/review";
import { formatDay } from "@/lib/format-date";
import outline from "../content/course/course.json" with { type: "json" };
import { checkAccessibility } from "./helpers/accessibility";
import { button, lessonFile, openStep, passStep, spoken, useVoices } from "./helpers/course";
import { addPhrases, givePremium, reviewOf, skipSpeaking } from "./helpers/database";
import { newEmail, signIn } from "./helpers/sign-in";

const main = (page: Page) => page.getByRole("main");
const lead = (page: Page) => page.locator("section[aria-labelledby=first]");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const box = (page: Page) => page.getByRole("textbox", { name: "In French" });
/** What the learner hears back. Its name is its heading. */
const result = (page: Page) => main(page).getByRole("group");
/** The browser's day: it runs on this computer's clock. */
const today = () => localDay();
const inDays = (days: number) => addDays(today(), days);

async function learner(page: Page, path = "/today") {
  const email = newEmail();
  await signIn(page, email, path);
  return email;
}

/** Finishes a lesson through the API, all right, as if on this day. */
async function finish(page: Page, lessonId: string, day = today()) {
  const { steps } = lessonFile(lessonId);
  const answers = Object.fromEntries(steps.filter(isMarked).map(({ id }) => [id, { right: true, tries: 1 }]));
  const response = await page.request.put(`/api/course/${lessonId}/progress`, {
    data: { run: 1, step: steps.length, answers, done: true, today: day },
  });
  expect(response.status()).toBe(200);
}

const three = [
  { fr: "J'arrive à suivre une réunion.", en: "I can follow a meeting." },
  { fr: "Je dois encore m'entraîner.", en: "I still need to practise." },
  { fr: "Je bloque sur une question.", en: "I'm stuck on a question." },
];

test.use({ viewport: { width: 390, height: 844 } });

test.describe("today", () => {
  test("a visitor signs in first, then comes back", async ({ page }) => {
    for (const path of ["/today", "/review", "/account"]) {
      await page.goto(path);
      await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(path)}`);
    }
  });

  test("a new learner: the initial test first, then the first lesson, and a way to add the exam date", async ({ page }) => {
    await learner(page);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("Today");
    await expect(lead(page)).toContainText("Find your starting point");
    await expect(lead(page).getByRole("link", { name: "Take the initial test" })).toHaveAttribute("href", "/start");
    const then = region(page, "Then").getByRole("listitem");
    await expect(then).toHaveCount(1);
    await expect(then).toContainText(outline.modules[0].lessons[0].title);
    await expect(then).toContainText(`About ${lessonFile("m01-l1").minutes} minutes`);
    await expect(region(page, "Your exam")).toContainText("Add your exam date");
    await expect(region(page, "Your exam").getByRole("link", { name: "Add my exam date" })).toHaveAttribute("href", "/account");
    await checkAccessibility(page, "today, new learner");
  });

  test("the day after a lesson: its phrases first, then the next lesson", async ({ page }) => {
    await learner(page);
    await finish(page, "m01-l1", inDays(-1));
    await page.reload();
    const count = lessonFile("m01-l1").phrases.length;
    await expect(lead(page)).toContainText(`Review ${count} phrases`);
    await expect(lead(page)).toContainText("About 4 minutes");
    // The lesson itself was finished today, by the server's clock: one lesson is enough, and more is offered.
    await expect(region(page, "Done today")).toContainText(outline.modules[0].lessons[0].title);
    await expect(region(page, "If you want more").getByRole("link")).toHaveAttribute("href", "/learn/m01-l2");
    await expect(region(page, "Your exam")).toContainText("You haven’t taken the initial test yet.");
    await checkAccessibility(page, "today, phrases due");
    await lead(page).getByRole("link", { name: "Start the review" }).click();
    await expect(page).toHaveURL("/review");
    await expect(main(page)).toContainText(`Phrase 1 of ${count}`);
  });

  test("a lesson that was begun leads, with what is left of it", async ({ page }) => {
    await learner(page);
    const { steps, minutes } = lessonFile("m01-l2");
    const step = Math.floor(steps.length / 2);
    await page.request.put("/api/course/m01-l2/progress", { data: { run: 1, step, answers: {}, done: false, today: today() } });
    await page.reload();
    await expect(lead(page)).toContainText("Carry on where you stopped");
    await expect(lead(page)).toContainText(`About ${Math.ceil(minutes * (1 - step / steps.length))} minutes left`);
    await expect(lead(page).getByRole("link", { name: "Continue the lesson" })).toHaveAttribute("href", "/learn/m01-l2");
  });

  test("answers that a lesson left on this device are sent, and the plan follows", async ({ page }) => {
    await learner(page);
    const { steps } = lessonFile("m01-l1");
    const last = steps.at(-1)!;
    await openStep(page, "m01-l1", last.id);
    await page.route("**/api/course/**", (route) => route.abort());
    await passStep(page, last);
    await expect(page.getByText("right first time")).toBeVisible();
    await page.goto("/today");
    await expect(main(page)).toContainText(outline.modules[0].lessons[0].title);
    await expect(region(page, "Done today")).toHaveCount(0);
    await page.unroute("**/api/course/**");
    await page.goto("/today");
    await expect(region(page, "Done today")).toContainText(outline.modules[0].lessons[0].title);
  });

  test("once the day's lesson is done and nothing is due, nothing more is asked", async ({ page }) => {
    await learner(page);
    await finish(page, "m01-l1");
    await page.reload();
    await expect(lead(page)).toContainText("That is enough for today");
    await expect(lead(page)).toContainText("come back tomorrow.");
    await expect(main(page)).not.toContainText(/streak|missed|behind/i);
  });

  test("a free learner with only locked lessons left is told so, and led to what premium adds", async ({ page }) => {
    const email = await learner(page);
    for (const id of ["m01-l1", "m01-l2", "m01-l3", "m01-l4", "m01-check"]) await finish(page, id);
    await page.reload();
    const premium = region(page, "You have finished every lesson that is open to you");
    await expect(premium).toContainText("The other 55 lessons are part of premium.");
    await expect(premium.getByRole("link", { name: "See what premium adds" })).toHaveAttribute("href", "/pricing");
    // Nothing is left that could wait until tomorrow.
    await expect(main(page)).not.toContainText("The rest can wait");
    await checkAccessibility(page, "today, only locked lessons left");
    givePremium(email);
    await page.reload();
    await expect(premium).toHaveCount(0);
    await expect(region(page, "If you want more").getByRole("link")).toHaveAttribute("href", "/learn/m02-l1");
  });

  test("the test under way can be carried on", async ({ page }) => {
    const email = await learner(page, "/start");
    await button(page, "Start with listening").click();
    await expect(page).toHaveURL("/start/listening");
    await page.goto("/today");
    await expect(lead(page).getByRole("link", { name: "Carry on with the initial test" })).toHaveAttribute("href", "/start");
    skipSpeaking(email);
    await page.reload();
    await expect(lead(page)).toContainText(outline.modules[0].lessons[0].title);
    await expect(main(page)).not.toContainText("initial test");
  });

  test("the day is the learner's own, not the server's", async ({ page, browser }) => {
    // These two are 25 hours apart, so their days always differ.
    const [ahead, behind] = ["Pacific/Kiritimati", "Pacific/Pago_Pago"];
    const dayIn = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
    const email = await learner(page);
    addPhrases(email, three.map((phrase) => ({ ...phrase, due: dayIn(ahead) })));
    const storageState = await page.context().storageState();
    for (const [timezoneId, due] of [[ahead, true], [behind, false]] as const) {
      const context = await browser.newContext({ storageState, timezoneId });
      const there = await context.newPage();
      const errors: string[] = [];
      there.on("console", (message) => void (message.type() === "error" && errors.push(message.text())));
      there.on("pageerror", (error) => void errors.push(error.message));
      await there.goto("/today");
      await expect(main(there)).toContainText(formatDay(dayIn(timezoneId), "UTC"));
      await expect(there.getByRole("link", { name: "Start the review" })).toHaveCount(due ? 1 : 0);
      await there.goto("/review");
      await expect(main(there)).toContainText(due ? "Phrase 1 of 3" : "Nothing to review today");
      expect(errors).toEqual([]);
      await context.close();
    }
  });
});

test.describe("review", () => {
  test("a right answer, an accent slip and a “show me”, then what comes back when", async ({ page }) => {
    await useVoices(page, ["fr-CA"]);
    const email = await learner(page, "/account");
    // Waiting longest first, so the order is known.
    addPhrases(email, three.map((phrase, i) => ({ ...phrase, due: inDays(i - 5), stage: i === 0 ? 1 : 0 })));
    await page.goto("/review");
    await expect(main(page)).toContainText("Phrase 1 of 3");
    await expect(page.getByRole("heading", { name: three[0].en })).toBeVisible();
    await expect(main(page)).not.toContainText(three[0].fr);
    await button(page, "Check").click();
    await expect(main(page)).toContainText("Type what you remember first");
    await checkAccessibility(page, "review, a question");

    await box(page).fill("j’arrive à suivre une réunion");
    await box(page).press("Enter");
    await expect(result(page)).toBeFocused();
    await expect(result(page)).toHaveAccessibleName("Right");
    await expect(result(page)).toHaveAccessibleDescription(/J'arrive à suivre une réunion\..*It comes back in 7 days\./);
    expect(await spoken(page)).toEqual([]);
    await result(page).getByRole("button", { name: /^Listen/ }).click();
    expect(await spoken(page)).toEqual([three[0].fr]);
    await checkAccessibility(page, "review, right");
    await button(page, "Next phrase").click();

    // An accent slip is corrected, and costs nothing.
    await expect(box(page)).toBeFocused();
    await box(page).fill("je dois encore m'entrainer");
    await button(page, "Check").click();
    await expect(main(page)).toContainText("Almost: only the accents are missing or different.");
    await expect(box(page)).toBeFocused();
    await checkAccessibility(page, "review, almost");
    await button(page, "Check").click();
    await expect(main(page)).toContainText("Not the same yet.");
    await box(page).fill("je dois encore m'entraîner");
    await button(page, "Check").click();
    await expect(result(page)).toContainText("Now it’s right");
    await expect(result(page)).toContainText("It comes back in 3 days.");
    await button(page, "Next phrase").click();

    await button(page, "Show me").click();
    await expect(result(page)).toContainText(three[2].fr);
    await expect(result(page)).toContainText("It comes back tomorrow.");
    await checkAccessibility(page, "review, shown");
    await button(page, "Finish the review").click();

    await expect(page.getByRole("heading", { name: "Review done" })).toBeFocused();
    await expect(main(page)).toContainText("You knew 2 of 3. The other one comes back tomorrow");
    const back = region(page, "When they come back");
    await expect(back.getByRole("heading", { level: 3 })).toHaveText([/^Tomorrow/, /^In 3 days/, /^In 7 days/]);
    await expect(back.getByRole("listitem").first()).toContainText(three[2].fr);
    await checkAccessibility(page, "review, done");
    await expect.poll(() => reviewOf(email)).toEqual({ [three[0].fr]: inDays(7), [three[1].fr]: inDays(3), [three[2].fr]: inDays(1) });

    await page.goto("/review");
    await expect(main(page)).toContainText("Nothing to review today");
    await expect(main(page)).toContainText(`The next phrase comes back tomorrow, ${formatDay(inDays(1), "UTC")}.`);
    await checkAccessibility(page, "review, nothing due");
  });

  test("another wording is the learner's to judge, and Today follows", async ({ page }) => {
    const email = await learner(page, "/account");
    addPhrases(email, three.map((phrase, i) => ({ ...phrase, due: inDays(i - 5) })));
    await page.goto("/review");
    await box(page).fill("Je peux suivre une réunion");
    await box(page).press("Enter");
    await expect(result(page)).toContainText("Not the same phrase");
    // Nothing is decided until the learner goes on.
    expect(reviewOf(email)[three[0].fr]).toBe(inDays(-5));
    await button(page, "Count it as known").click();
    await box(page).fill("aucune idée");
    await box(page).press("Enter");
    await button(page, "Next phrase").click();
    await expect.poll(() => [reviewOf(email)[three[0].fr], reviewOf(email)[three[1].fr]]).toEqual([inDays(3), inDays(1)]);
    // Left in the middle: the last phrase still waits.
    await page.goto("/today");
    await expect(lead(page)).toContainText("Review 1 phrase");
  });

  test("answers given without a connection are sent when it returns", async ({ page }) => {
    const email = await learner(page, "/account");
    addPhrases(email, three.slice(0, 2).map((phrase) => ({ ...phrase, due: today() })));
    await page.goto("/review");
    await page.route("**/api/review/**", (route) => route.abort());
    for (const name of ["Next phrase", "Finish the review"]) {
      await button(page, "Show me").click();
      await button(page, name).click();
    }
    await expect(main(page)).toContainText("No connection right now. Keep this page open");
    await page.unroute("**/api/review/**");
    await page.evaluate(() => void dispatchEvent(new Event("online")));
    await expect.poll(() => Object.values(reviewOf(email))).toEqual([inDays(1), inDays(1)]);
    await expect(main(page)).not.toContainText("No connection");
  });

  test("a long queue comes in short reviews", async ({ page }) => {
    const email = await learner(page, "/account");
    addPhrases(email, Array.from({ length: 18 }, (_, i) => ({ fr: `Phrase ${i}`, en: `Sentence ${i}`, due: today() })));
    await page.goto("/today");
    await expect(lead(page)).toContainText("Review 15 phrases");
    await expect(lead(page)).toContainText("18 are waiting, and 15 are enough for one go.");
    await page.goto("/review");
    for (let i = 0; i < 15; i++) {
      await expect(main(page)).toContainText(`Phrase ${i + 1} of 15`);
      await button(page, "Show me").click();
      await button(page, i < 14 ? "Next phrase" : "Finish the review").click();
    }
    await expect(main(page)).toContainText("3 phrases more are waiting.");
    await page.getByRole("link", { name: "Review 3 more" }).click();
    await expect(main(page)).toContainText("Phrase 1 of 3");
  });

  test("before the first lesson it says where phrases come from", async ({ page }) => {
    await learner(page, "/review");
    await expect(main(page)).toContainText("No phrases yet");
    await expect(main(page).getByRole("link", { name: "See what to do today" })).toHaveAttribute("href", "/today");
    await checkAccessibility(page, "review, no phrases");
  });

  test("a whole phrase with the keyboard alone", async ({ page }) => {
    await useVoices(page, ["fr-CA"]);
    const email = await learner(page, "/account");
    addPhrases(email, three.slice(0, 2).map((phrase, i) => ({ ...phrase, due: inDays(i - 1) })));
    await page.goto("/review");
    await box(page).focus();
    await page.keyboard.type("j'arrive à suivre une réunion");
    await page.keyboard.press("Enter");
    await expect(result(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(result(page).getByRole("button", { name: /^Listen/ })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(button(page, "Next phrase")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(box(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(button(page, "Show me")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(result(page)).toBeFocused();
  });
});
