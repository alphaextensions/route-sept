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
    await expect(lead(page)).toContainText(`About ${Math.ceil(count / 2)} minutes`);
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
    await expect(premium).toContainText(`The other ${outline.modules.length * 5 - 5} lessons are part of premium.`);
    await expect(premium.getByRole("link", { name: "See what premium adds" })).toHaveAttribute("href", "/pricing");
    // Nothing is left that could wait until tomorrow.
    await expect(main(page)).not.toContainText("The rest can wait");
    await checkAccessibility(page, "today, only locked lessons left");
    givePremium(email);
    await page.reload();
    await expect(premium).toHaveCount(0);
    await expect(region(page, "If you want more").getByRole("link")).toHaveAttribute("href", "/learn/m02-l1");
  });

  test("a finished course has its own words: well done, and what to do now", async ({ page }) => {
    const email = await learner(page);
    givePremium(email);
    const ids = outline.modules.flatMap(({ id, lessons }) => [...lessons.map((lesson) => lesson.id), `${id}-check`]);
    await Promise.all(ids.map((id) => finish(page, id)));
    await page.reload();
    const done = region(page, "You have finished the course");
    await expect(done).toContainText("come back tomorrow.");
    await expect(done.getByRole("link", { name: "See my progress" })).toHaveAttribute("href", "/progress");
    await expect(main(page)).not.toContainText("enough for today");
    await expect(main(page)).not.toContainText(/score|guarantee|you will pass|ready for/i);
    await checkAccessibility(page, "today, course finished");
    skipSpeaking(email);
    // Phrases that are due still come first.
    addPhrases(email, [{ fr: "Une phrase de plus.", en: "One more phrase.", due: today() }]);
    await page.reload();
    await expect(lead(page)).toContainText("Review 1 phrase");
    await expect(done).toBeVisible();
  });

  test("when the time is short, the learner chooses what to leave out, and the mock exams stay", async ({ page }) => {
    const email = await learner(page, "/account");
    givePremium(email);
    await finish(page, "m01-l1");
    await page.getByLabel("Exam date").fill(inDays(60));
    await page.getByRole("radio", { name: "30 min" }).check();
    await button(page, "Save").click();
    await expect(main(page)).toContainText("Saved. Your daily page");
    await page.goto("/today");
    const exam = region(page, "Your exam");
    await expect(exam).toContainText(/Time is short: the \d+ lessons left would take about \d+ minutes a day with your review and the mock exams, and you planned 30\./);
    await exam.locator("summary").click();
    const status = exam.getByRole("status").filter({ hasText: "With this choice" });
    const minutes = async () => Number(/about (\d+) minutes/.exec((await status.textContent())!)![1]);
    const before = await minutes();
    for (const name of [/^7\. /, /^12\. /, /^13\. /]) await exam.getByRole("checkbox", { name }).check();
    expect(await minutes()).toBeLessThan(before);
    // The last module can't go, and nor can a mock exam.
    await expect(exam.getByRole("checkbox", { name: /Exam ready|Mock/ })).toHaveCount(0);
    await checkAccessibility(page, "what to leave out");
    await button(page, "Save my plan").click();
    await expect(status).toContainText("Saved.");
    const after = await minutes();
    await page.reload();
    await expect(exam.getByRole("checkbox", { name: /^12\. / })).toBeChecked();
    expect(await minutes()).toBe(after);

    // Without an exam date it can still be put back, and the choice stays there to say so.
    await page.goto("/account");
    await page.getByLabel("Exam date").fill("");
    await button(page, "Save").click();
    await expect(main(page)).toContainText("Saved. Your daily page");
    await page.goto("/today");
    await expect(exam.getByRole("checkbox", { name: /^12\. / })).toBeChecked();
    await expect(exam).not.toContainText("With this choice");
    for (const name of [/^7\. /, /^12\. /, /^13\. /]) await exam.getByRole("checkbox", { name }).uncheck();
    await button(page, "Save my plan").click();
    await expect(exam.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
    await expect(button(page, "Save my plan")).toBeFocused();
    await page.reload();
    await expect(exam).toBeVisible();
    await expect(exam.locator("summary")).toHaveCount(0);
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
    await expect(result(page)).toContainText(/J'arrive à suivre une réunion\..*It comes back in 7 days\./);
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

  test("another form that the lesson accepts is right too", async ({ page }) => {
    const { phrases } = lessonFile("m01-l1");
    const phrase = phrases.find(({ also }) => also?.length)!;
    const email = await learner(page, "/account");
    addPhrases(email, [{ fr: phrase.fr, en: phrase.en, due: inDays(-1) }]);
    await page.goto("/review");
    await box(page).fill(phrase.also![0]);
    await box(page).press("Enter");
    await expect(result(page)).toContainText("Your form is right too.");
    await expect(result(page)).toContainText(phrase.fr);
  });

  test("another wording is the learner's to judge, and Today follows", async ({ page }) => {
    const email = await learner(page, "/account");
    addPhrases(email, three.map((phrase, i) => ({ ...phrase, due: inDays(i - 5) })));
    await page.goto("/review");
    await box(page).fill("Je comprends les réunions");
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

  test.describe("on another day", () => {
    test.use({ timezoneId: "UTC" });
    const DAY = 86_400_000;
    const utc = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
    /** The tab is shown again, on this day. */
    const comeBack = async (page: Page, offset: number) => {
      await page.clock.setFixedTime(Date.now() + offset * DAY);
      await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
    };

    test("a review left open overnight has the new day's phrases in the morning", async ({ page }) => {
      const email = await learner(page, "/account");
      addPhrases(email, [{ ...three[0], due: utc(-1) }, { ...three[1], due: utc(0) }]);
      await page.clock.setFixedTime(Date.now() - DAY);
      await page.goto("/review");
      await expect(main(page)).toContainText("Phrase 1 of 1");
      await button(page, "Show me").click();
      await button(page, "Finish the review").click();
      await expect(main(page)).toContainText("Review done");
      await expect.poll(() => reviewOf(email)[three[0].fr]).toBe(utc(0));
      // The same evening its end stays.
      await comeBack(page, -1);
      await expect(main(page)).toContainText("Review done");
      await comeBack(page, 0);
      await expect(main(page)).toContainText("Phrase 1 of 2");
    });

    test("phrases added since the page was made come with the new day", async ({ page }) => {
      await page.addInitScript(() => {
        const listeners = new Set<unknown>();
        Object.assign(window, { onReturn: listeners });
        const { addEventListener, removeEventListener } = document;
        document.addEventListener = (type: string, listener: never, options?: never) => {
          if (type === "visibilitychange") listeners.add(listener);
          addEventListener.call(document, type, listener, options);
        };
        document.removeEventListener = (type: string, listener: never, options?: never) => {
          if (type === "visibilitychange") listeners.delete(listener);
          removeEventListener.call(document, type, listener, options);
        };
      });
      const email = await learner(page, "/account");
      addPhrases(email, [{ ...three[0], due: utc(-1) }]);
      await page.clock.setFixedTime(Date.now() - DAY);
      await page.goto("/review");
      await expect(main(page)).toContainText("Phrase 1 of 1");
      addPhrases(email, [{ ...three[1], due: utc(0) }]);
      await page.clock.setFixedTime(Date.now());
      // Unlike a script, the browser lets React show the new day before it tells the next listener of the return.
      await page.evaluate(async () => {
        for (const listener of (window as unknown as { onReturn: Set<() => void> }).onReturn) {
          listener();
          await new Promise((resolve) => setTimeout(resolve));
        }
      });
      await expect(main(page)).toContainText("Phrase 1 of 2");
    });

    test("nothing to review becomes a review when its day comes", async ({ page }) => {
      const email = await learner(page, "/account");
      addPhrases(email, [{ ...three[0], due: utc(0) }]);
      await page.clock.setFixedTime(Date.now() - DAY);
      await page.goto("/review");
      await expect(main(page)).toContainText("Nothing to review today");
      await comeBack(page, 0);
      await expect(main(page)).toContainText("Phrase 1 of 1");
    });

    test("a review not begun yet takes the new day's phrases", async ({ page }) => {
      const email = await learner(page, "/account");
      addPhrases(email, [{ ...three[0], due: utc(-1) }, { ...three[1], due: utc(0) }]);
      await page.clock.setFixedTime(Date.now() - DAY);
      await page.goto("/review");
      await expect(main(page)).toContainText("Phrase 1 of 1");
      await comeBack(page, 0);
      await expect(main(page)).toContainText("Phrase 1 of 2");
    });

    test("on a device whose clock is days off, answers are saved by the server's day", async ({ page }) => {
      const email = await learner(page, "/account");
      addPhrases(email, [{ ...three[0], due: utc(0) }]);
      await page.clock.setFixedTime(Date.now() + 10 * DAY);
      await page.goto("/review");
      await button(page, "Show me").click();
      await button(page, "Finish the review").click();
      await expect.poll(() => reviewOf(email)[three[0].fr]).toBe(utc(1));
    });

    test("an answer after midnight counts from the new day", async ({ page }) => {
      const email = await learner(page, "/account");
      addPhrases(email, three.slice(0, 2).map((phrase, i) => ({ ...phrase, due: utc(i - 3) })));
      await page.clock.setFixedTime(Date.now() - DAY);
      await page.goto("/review");
      await button(page, "Show me").click();
      await button(page, "Next phrase").click();
      await box(page).fill("je dois");
      await comeBack(page, 0);
      // What was being typed is still there.
      await expect(box(page)).toHaveValue("je dois");
      await button(page, "Show me").click();
      await button(page, "Finish the review").click();
      await expect.poll(() => reviewOf(email)).toEqual({ [three[0].fr]: utc(0), [three[1].fr]: utc(1) });
    });
  });

  test("Review in the bar, pressed on the review itself, looks again", async ({ page }) => {
    const email = await learner(page, "/account");
    addPhrases(email, [{ ...three[0], due: today() }, { ...three[1], due: today() }]);
    await page.goto("/review");
    const again = page.getByRole("navigation", { name: "Your pages" }).getByRole("link", { name: "Review" });
    /** Presses Review, and waits until what came back is on the page. */
    const press = async () => {
      const load = (await main(page).getAttribute("data-load"))!;
      await again.click();
      await expect(main(page)).not.toHaveAttribute("data-load", load);
    };
    // Not in the middle of one: what is typed stays, and so does an answer.
    await box(page).fill("j'arr");
    await press();
    await expect(box(page)).toHaveValue("j'arr");
    await button(page, "Show me").click();
    await expect.poll(() => Object.values(reviewOf(email)).sort()).toEqual([today(), inDays(1)]);
    await press();
    await expect(result(page)).toHaveAccessibleName("Here it is");
    await expect(main(page)).toContainText("Phrase 1 of 2");
    await button(page, "Next phrase").click();
    await button(page, "Show me").click();
    await button(page, "Finish the review").click();
    await expect(main(page)).toContainText("You knew 0 of 2. The other 2 come back tomorrow");
    await expect(main(page)).toContainText("Review done");
    await expect.poll(() => Object.values(reviewOf(email))).toEqual([inDays(1), inDays(1)]);
    await again.click();
    await expect(main(page)).toContainText("Nothing to review today");
    addPhrases(email, [{ ...three[2], due: today() }]);
    await again.click();
    await expect(main(page)).toContainText("Phrase 1 of 1");
  });

  test("answers left unsent are kept on the device and sent from the daily page", async ({ page }) => {
    const email = await learner(page, "/account");
    addPhrases(email, three.slice(0, 2).map((phrase) => ({ ...phrase, due: today() })));
    await page.goto("/review");
    await page.route("**/api/review/**", (route) => route.abort());
    for (const name of ["Next phrase", "Finish the review"]) {
      await button(page, "Show me").click();
      await button(page, name).click();
    }
    // Opened again, it doesn't ask what was answered.
    await page.goto("/review");
    await expect(main(page)).toContainText("Your answers from the review are safe on this device");
    await expect(main(page)).toContainText("You have answered 2 phrases, and nothing else is due.");
    expect(Object.values(reviewOf(email))).toEqual([today(), today()]);
    await page.unroute("**/api/review/**");
    await page.goto("/today");
    await expect.poll(() => Object.values(reviewOf(email))).toEqual([inDays(1), inDays(1)]);
    await expect(page.getByRole("link", { name: "Start the review" })).toHaveCount(0);
  });

  test("Today is right even when the last answer is slow to arrive", async ({ page }) => {
    const email = await learner(page, "/account");
    addPhrases(email, [{ ...three[0], due: today() }]);
    await page.goto("/review");
    await page.route("**/api/review/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      await route.continue();
    });
    await button(page, "Show me").click();
    await button(page, "Finish the review").click();
    await page.getByRole("link", { name: "Back to today" }).click();
    await expect(page).toHaveURL("/today");
    await expect(page.getByRole("link", { name: "Start the review" })).toHaveCount(0);
    await expect(main(page)).toContainText(outline.modules[0].lessons[0].title);
  });

  test("after a wrong answer to a long phrase the way on is in sight", async ({ page }) => {
    const email = await learner(page, "/account");
    const long = { fr: "Même si je comprends cet argument, je ne suis pas tout à fait convaincu par sa conclusion.", en: "Even though I understand that argument, I'm not entirely convinced by its conclusion." };
    addPhrases(email, [{ ...long, due: inDays(-1) }, { ...three[0], due: today() }]);
    await page.goto("/review");
    await box(page).fill("Même si je comprends, je ne suis pas d'accord avec sa conclusion");
    await button(page, "Check").click();
    await expect(result(page)).toBeFocused();
    const next = (await button(page, "Next phrase").boundingBox())!;
    const bar = (await page.getByRole("navigation", { name: "Your pages" }).boundingBox())!;
    expect(next.y + next.height).toBeLessThanOrEqual(bar.y);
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
    await expect(main(page)).toContainText("No connection right now. Your answers from the review are safe on this device");
    await page.unroute("**/api/review/**");
    await page.evaluate(() => void dispatchEvent(new Event("online")));
    await expect.poll(() => Object.values(reviewOf(email))).toEqual([inDays(1), inDays(1)]);
    await expect(main(page)).not.toContainText("No connection");
  });

  test("a long queue comes in short reviews", async ({ page }) => {
    const email = await learner(page, "/account");
    addPhrases(email, Array.from({ length: 18 }, (_, i) => ({ fr: `Phrase ${i}`, en: `Sentence ${i}`, due: today() })));
    await page.goto("/today");
    await expect(lead(page)).toContainText("Review 18 phrases");
    await expect(lead(page)).toContainText("They come 15 at a time");
    await page.goto("/review");
    for (let i = 0; i < 15; i++) {
      await expect(main(page)).toContainText(`Phrase ${i + 1} of 15`);
      await button(page, "Show me").click();
      await button(page, i < 14 ? "Next phrase" : "Finish the review").click();
    }
    await expect(main(page)).toContainText("3 phrases more are waiting. More today? 30 a day are plenty");
    await page.getByRole("link", { name: "Review 3 more" }).click();
    await expect(main(page)).toContainText("Phrase 1 of 3");
  });

  test("with a long queue and no connection, the others come once the answers are sent", async ({ page }) => {
    const email = await learner(page, "/account");
    addPhrases(email, Array.from({ length: 16 }, (_, i) => ({ fr: `Phrase ${i}`, en: `Sentence ${i}`, due: today() })));
    await page.goto("/review");
    await page.route("**/api/review/**", (route) => route.abort());
    for (let i = 0; i < 15; i++) {
      await button(page, "Show me").click();
      await button(page, i < 14 ? "Next phrase" : "Finish the review").click();
    }
    await page.goto("/review");
    await expect(main(page)).toContainText("You have answered 15 phrases. 1 phrase more can come once your answers are sent.");
    await page.unroute("**/api/review/**");
    await page.evaluate(() => void dispatchEvent(new Event("online")));
    await expect(main(page)).toContainText("Phrase 1 of 1");
  });

  test("other work that can't be sent doesn't hold back the next phrases", async ({ page }) => {
    const email = await learner(page, "/account");
    const id = await page.locator("input[name=learner]").first().inputValue();
    // Answers in a lesson that is locked by now.
    await page.evaluate(
      (key) => localStorage.setItem(key, JSON.stringify({ run: 1, step: 1, answers: {}, done: false, unsaved: true })),
      `route-sept:${id}:lesson:m02-l1`,
    );
    addPhrases(email, Array.from({ length: 16 }, (_, i) => ({ fr: `Phrase ${i}`, en: `Sentence ${i}`, due: today() })));
    await page.goto("/review");
    for (let i = 0; i < 15; i++) {
      await button(page, "Show me").click();
      await button(page, i < 14 ? "Next phrase" : "Finish the review").click();
    }
    await expect(main(page)).toContainText("Some work from an earlier lesson can’t be saved");
    await expect(page.getByRole("link", { name: "Review 1 more" })).toBeVisible();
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
