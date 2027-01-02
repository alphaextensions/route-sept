import { expect, test, type Page } from "@playwright/test";
import { checkAccessibility } from "./helpers/accessibility";
import { heading, hear, options, playButton, skipTo, speedUpRecordings, startTest } from "./helpers/listening";
import { newEmail, signIn } from "./helpers/sign-in";

const next = (page: Page) => page.getByRole("button", { name: "Next" });
const seeResult = (page: Page) => page.getByRole("button", { name: "See my result" });
const clock = (page: Page) => page.getByRole("timer");
async function secondsLeft(page: Page): Promise<number> {
  const [, minutes, seconds] = /(\d+):(\d\d)/.exec(await clock(page).innerText())!;
  return Number(minutes) * 60 + Number(seconds);
}
const answerSaved = (page: Page) => page.waitForResponse((response) => response.url().endsWith("/answers") && response.status() === 204);

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });
    test.beforeEach(({ page }) => speedUpRecordings(page));

    test("question and options are absent until the recording ends", async ({ page }) => {
      await signIn(page, newEmail(), "/practice/listening");
      const started = page.waitForResponse((response) => response.url().endsWith("/api/attempts"));
      await page.getByRole("button", { name: "Start the test" }).click();
      const { question, options: texts } = (await (await started).json()).questions[0];

      await expect(heading(page, 1)).toBeFocused();
      await expect(playButton(page)).toBeEnabled();
      const hidden = async () => {
        const html = await page.locator("main").innerHTML();
        for (const text of [question, ...texts]) expect(html).not.toContain(text);
      };
      await hidden();
      // Hold the recording just before its end.
      await page.evaluate(() => {
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          (window as unknown as { recording: HTMLMediaElement }).recording = this;
          this.addEventListener("playing", () => (this.playbackRate = 0), { once: true });
          return play.call(this);
        };
      });
      await playButton(page).click();
      await expect(page.getByText("Playing…")).toBeVisible();
      await hidden();
      await page.evaluate(() => {
        (window as unknown as { recording: HTMLMediaElement }).recording.playbackRate = 16;
      });
      await expect(page.getByText(question)).toBeVisible();
      await expect(page.getByText(question)).toBeFocused();
      await expect(page.getByText(question)).toHaveAttribute("lang", "fr");
      for (const text of texts) await expect(page.getByRole("radio", { name: text })).toBeVisible();
    });

    test("a played recording cannot be replayed", async ({ page }) => {
      await startTest(page);
      // The server never hears that it was played.
      await page.route("**/heard", (route) => route.abort());
      await hear(page);
      await expect(playButton(page)).toHaveCount(0);
      await page.reload();
      await expect(options(page)).toHaveCount(4);
      await expect(page.getByText("Played. Now answer the question.")).toBeVisible();
      await expect(playButton(page)).toHaveCount(0);
    });

    test("reload on question 5 returns to question 5, still played, with less time left", async ({ page }) => {
      await startTest(page);
      await skipTo(page, 5);
      await hear(page);
      const saved = answerSaved(page);
      await options(page).nth(2).check();
      await saved;
      const before = await secondsLeft(page);
      await expect.poll(() => secondsLeft(page)).toBeLessThan(before);
      await page.reload();
      await expect(heading(page, 5)).toBeVisible();
      await expect(options(page).nth(2)).toBeChecked();
      await expect(playButton(page)).toHaveCount(0);
      expect(await secondsLeft(page)).toBeLessThan(before);
    });

    test("a blocked recording shows the transcript and the question", async ({ page }) => {
      await page.route("**/audio/*", (route) => route.abort());
      await startTest(page);
      await playButton(page).click();
      const message = page.getByText("The recording wouldn’t play. Read the transcript instead.");
      await expect(message).toBeFocused();
      await expect(message).toContainText("An answer from the text counts in your score, but not towards a listening level. This test then gives no listening level.");
      await expect(page.getByText("Bonjour monsieur, vous désirez ?")).toBeVisible();
      await expect(options(page)).toHaveCount(4);
      await options(page).first().check();
      await page.reload();
      await expect(page.getByText("Bonjour monsieur, vous désirez ?")).toBeVisible();
      await next(page).click();
      await expect(heading(page, 2)).toBeVisible();
    });

    test("going offline on question 12, answering, then reconnecting keeps the answer in the result", async ({ page, context }) => {
      await startTest(page);
      await skipTo(page, 12);
      await hear(page);
      await context.setOffline(true);
      await options(page).nth(1).check();
      await expect(page.getByText("No connection right now.").first()).toBeVisible();
      await seeResult(page).click();
      await expect(page.getByText("Your answers are safe on this device.").first()).toBeVisible();
      await expect(page.getByText(/of 12/)).toHaveCount(0);

      const finished = page.waitForResponse((response) => response.url().endsWith("/finish") && response.ok());
      await context.setOffline(false);
      const result = await (await finished).json();
      expect(result.review[11].chosen).toBe(1);
      await expect(page).toHaveURL(`/results/${result.id}`);
      await expect(page.getByRole("heading", { name: `${result.correct} of 12` })).toBeVisible();
      await expect(page.getByRole("main")).toContainText("estimate");
    });

    test('the clock reaching zero ends the test with "Time is up"', async ({ page }) => {
      await page.clock.install();
      await startTest(page);
      await hear(page);
      await options(page).nth(3).check();
      const finished = page.waitForResponse((response) => response.url().endsWith("/finish"));
      await page.clock.fastForward("11:00");
      expect((await (await finished).json()).review[0].chosen).toBe(3);
      await expect(page).toHaveURL(/\/results\//);
      await expect(page.getByText("Time is up.")).toBeVisible();
    });

    test("no answer data appears in any response before finish", async ({ page }) => {
      const bodies: Promise<string>[] = [];
      page.on("response", (response) => {
        const { pathname } = new URL(response.url());
        if (pathname.startsWith("/api/") || pathname.startsWith("/practice/")) bodies.push(response.text().catch(() => ""));
      });
      await startTest(page);
      await hear(page);
      const saved = answerSaved(page);
      await options(page).first().check();
      await saved;
      await next(page).click();
      await hear(page);
      await page.reload();
      await expect(options(page)).toHaveCount(4);
      const all = await Promise.all(bodies);
      expect(all.length).toBeGreaterThan(4);
      for (const body of all) {
        expect(body).not.toMatch(/\\?"(answer|why|script|level|option_?order|correct|right|choice)\\?":/i);
        expect(body).not.toContain("Ça fait quatre dollars cinquante");
      }
    });

    test("no accessibility violations in light and dark mode", async ({ page }) => {
      test.slow();
      const check = (state: string) => checkAccessibility(page, state);
      await page.goto("/");
      await check("home");
      await page.goto("/sign-in");
      await check("sign-in");
      await signIn(page, newEmail(), "/progress");
      await check("progress");
      await page.goto("/practice/listening");
      await expect(page.getByRole("button", { name: "Start the test" })).toBeEnabled();
      await check("start");
      await page.getByRole("button", { name: "Start the test" }).click();
      await expect(playButton(page)).toBeVisible();
      await check("before playing");
      await hear(page);
      await options(page).first().check();
      await check("question");
      await page.getByRole("button", { name: "Leave" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await check("leaving");
      await page.getByRole("button", { name: "Leave the test" }).click();
      await expect(page.getByRole("button", { name: "Resume the test" })).toBeVisible();
      await check("resume");
      await page.getByRole("button", { name: "Resume the test" }).click();
      await skipTo(page, 12);
      await hear(page);
      await seeResult(page).click();
      await expect(page).toHaveURL(/\/results\//);
      await expect(page.getByRole("heading", { name: "0 of 12" }).or(page.getByRole("heading", { name: "1 of 12" }))).toBeVisible();
      await check("result");
      await page.goto("/results/none");
      await check("not found");
    });
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(({ page }) => speedUpRecordings(page));

  test("a whole test by keyboard, from the home page to the result", async ({ page }) => {
    test.slow();
    await signIn(page, newEmail());
    await page.goto("/");
    await page.getByRole("link", { name: "Listening test" }).press("Enter");
    await page.getByRole("button", { name: "Start the test" }).press("Enter");
    for (let number = 1; number <= 12; number++) {
      await expect(heading(page, number)).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(playButton(page)).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(options(page)).toHaveCount(4);
      // Without an answer, Enter must not skip the question.
      await page.keyboard.press("Enter");
      await page.keyboard.press("abcd"[number % 4]);
      await expect(options(page).nth(number % 4)).toBeChecked();
      // There is no way back, so one Enter goes to the button and the next one presses it.
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: /^(Next|Finish|See)/ })).toBeFocused();
      await expect(heading(page, number)).toBeVisible();
      await page.keyboard.press("Enter");
    }
    await expect(page).toHaveURL(/\/results\//);
    await expect(page.getByRole("heading", { name: / of 12$/ })).toBeVisible();
    await expect(page.getByText(/^(Below NCLC 4|Roughly NCLC \d|NCLC 10 or higher)$/)).toBeVisible();

    // The next test is a new one.
    await page.goto("/practice/listening");
    await page.getByRole("button", { name: "Start the test" }).click();
    await expect(heading(page, 1)).toBeVisible();
  });

  test("leaving asks first, by button and by the browser's back, and says the clock keeps running", async ({ page }) => {
    await startTest(page);
    const dialog = page.getByRole("dialog", { name: "Leave the test?" });
    for (const leave of [() => page.getByRole("button", { name: "Leave" }).click(), () => page.goBack()]) {
      await leave();
      await expect(dialog).toContainText("The clock keeps running");
      await dialog.getByRole("button", { name: "Stay" }).click();
      await expect(dialog).toBeHidden();
      await expect(heading(page, 1)).toBeVisible();
    }
    await page.getByRole("button", { name: "Leave" }).click();
    await dialog.getByRole("button", { name: "Leave the test" }).click();
    await expect(page.getByText("Question 1 of 12")).toBeVisible();
    await expect(clock(page)).toBeVisible();
    // Coming back later, in a new tab.
    const tab = await page.context().newPage();
    await tab.goto("/practice/listening");
    await tab.getByRole("button", { name: "Resume the test" }).click();
    await expect(heading(tab, 1)).toBeVisible();
  });

  test("signed out in the middle: the answer is kept, and signing in goes back to the test", async ({ page }) => {
    const email = newEmail();
    await signIn(page, email, "/practice/listening");
    await page.getByRole("button", { name: "Start the test" }).click();
    await hear(page);
    await page.context().clearCookies();
    await options(page).nth(2).check();
    const link = page.getByRole("link", { name: "Sign in again" });
    await expect(link).toHaveAttribute("href", "/sign-in?next=%2Fpractice%2Flistening");
    const saved = page.waitForRequest((request) => request.url().endsWith("/answers"));
    await signIn(page, email, "/practice/listening");
    expect((await saved).postDataJSON().answers).toMatchObject([{ itemId: "l1", position: 2, rev: 1 }]);
    await expect(heading(page, 1)).toBeVisible();
    await expect(options(page).nth(2)).toBeChecked();
  });

  test("another learner on the same device gets a test of their own", async ({ page }) => {
    await startTest(page);
    await hear(page);
    await page.route("**/answers", (route) => route.abort());
    await options(page).nth(2).check();
    await page.unroute("**/answers");
    await page.context().clearCookies();
    const requests: string[] = [];
    page.on("request", (request) => void (request.url().includes("/api/") && requests.push(request.url())));
    await signIn(page, newEmail(), "/practice/listening");
    await expect(page.getByRole("button", { name: "Start the test" })).toBeEnabled();
    expect(requests).toEqual([]);
    await page.getByRole("button", { name: "Start the test" }).click();
    await expect(heading(page, 1)).toBeVisible();
    await expect(playButton(page)).toBeEnabled();
  });

  test("a page left open by one learner never mixes with the next one's test", async ({ page, context }) => {
    const ana = newEmail();
    await signIn(page, ana, "/practice/listening");
    await page.getByRole("button", { name: "Start the test" }).click();
    await hear(page);
    await page.route("**/answers", (route) => route.abort());
    await options(page).nth(2).check();
    await expect(page.getByText("No connection right now.").first()).toBeVisible();
    const stored = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
    const before = await stored();

    // Ana's page is still asking about her test when Ben signs in from another tab.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/api\/attempts\/[^/]+$/, async (route) => {
      await held;
      await route.continue();
    });
    await page.reload();
    await expect(page.getByText("Checking for a running test…")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start the test" })).toHaveCount(0);
    await context.clearCookies();
    const tab = await context.newPage();
    await signIn(tab, newEmail(), "/practice/listening");
    await expect(tab.getByRole("button", { name: "Start the test" })).toBeEnabled();
    release();
    await expect(page.getByText("Another account is signed in now.").first()).toBeVisible();
    expect(await stored()).toEqual(before);

    // Ben carries on in Ana's tab: his test is stored as his.
    await page.getByRole("link", { name: "Continue with the account that is signed in" }).click();
    await page.getByRole("button", { name: "Start the test" }).click();
    await expect(heading(page, 1)).toBeVisible();
    const after = await stored();
    expect(after).toMatchObject(before);
    const owners = Object.keys(after).filter((key) => key.endsWith(":attempt")).map((key) => key.split(":")[1]);
    expect(new Set(owners).size).toBe(2);
    await tab.close();

    // Ana comes back, and her answer is there and gets sent.
    await page.unrouteAll();
    await context.clearCookies();
    const saved = answerSaved(page);
    await signIn(page, ana, "/practice/listening");
    expect((await saved).request().postDataJSON().answers).toMatchObject([{ itemId: "l1", position: 2 }]);
    const resume = page.getByRole("button", { name: "Resume the test" });
    await resume.or(options(page).first()).first().waitFor();
    if (await resume.isVisible()) await resume.click();
    await expect(options(page).nth(2)).toBeChecked();
  });

  test("starting on a page made for someone else loads the page again for the learner signed in", async ({ page, context }) => {
    await signIn(page, newEmail(), "/practice/listening");
    await expect(page.getByRole("button", { name: "Start the test" })).toBeEnabled();
    await context.clearCookies();
    const tab = await context.newPage();
    await signIn(tab, newEmail(), "/practice/listening");
    const reloaded = page.waitForEvent("load");
    await page.getByRole("button", { name: "Start the test" }).click();
    await reloaded;
    await page.getByRole("button", { name: "Start the test" }).click();
    await expect(heading(page, 1)).toBeVisible();
    // The other tab, made for the same learner, finds the same test.
    await tab.reload();
    await expect(tab.getByRole("button", { name: "Resume the test" })).toBeVisible();
  });

  test("another learner's sign-in doesn't lose a test in which nothing was done yet", async ({ page, context }) => {
    const ana = newEmail();
    await signIn(page, ana, "/practice/listening");
    await page.getByRole("button", { name: "Start the test" }).click();
    await expect(heading(page, 1)).toBeVisible();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/api\/attempts\/[^/]+$/, async (route) => {
      await held;
      await route.continue();
    });
    await page.reload();
    await expect(page.getByText("Checking for a running test…")).toBeVisible();
    await context.clearCookies();
    const tab = await context.newPage();
    await signIn(tab, newEmail(), "/practice/listening");
    const reloaded = page.waitForEvent("load");
    release();
    await reloaded;
    await expect(page.getByRole("button", { name: "Start the test" })).toBeEnabled();
    await page.unrouteAll();
    await context.clearCookies();
    await signIn(page, ana, "/practice/listening");
    await expect(heading(page, 1)).toBeVisible();
  });

  test("a recording can't be wound back or started again by media keys", async ({ page }) => {
    await page.addInitScript(() => {
      const actions = ((window as unknown as { actions: Record<string, unknown> }).actions = {});
      const set = MediaSession.prototype.setActionHandler;
      MediaSession.prototype.setActionHandler = function (action, handler) {
        Object.assign(actions, { [action]: handler });
        set.call(this, action, handler);
      };
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        (window as unknown as { recording: HTMLMediaElement }).recording = this;
        // Slow enough not to end while the test is looking.
        this.addEventListener("playing", () => (this.playbackRate = 2), { once: true });
        return play.call(this);
      };
    });
    await startTest(page);
    await playButton(page).click();
    type Win = { recording: HTMLMediaElement; actions: Record<string, (() => void) | null> };
    await page.waitForFunction(() => (window as unknown as Win).recording?.currentTime > 2);
    const wound = await page.evaluate(async () => {
      const { recording, actions } = window as unknown as Win;
      recording.playbackRate = 1;
      for (const action of ["seekbackward", "seekto", "previoustrack"]) actions[action]!();
      const before = recording.currentTime;
      const seeked = new Promise<void>((resolve) => {
        recording.addEventListener("seeked", () => void (recording.currentTime > 1 && resolve()));
      });
      recording.currentTime = 0;
      await seeked;
      return { before, after: recording.currentTime };
    });
    expect(wound.after).toBeGreaterThan(wound.before - 1.5);

    // Paused by the system, then carried on by it from the same place.
    await page.evaluate(() => (window as unknown as Win).actions.pause!());
    await expect(page.getByRole("button", { name: "Carry on with the recording" })).toBeVisible();
    await page.evaluate(() => (window as unknown as Win).actions.play!());
    await expect(page.getByText("Playing…")).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as Win).recording.currentTime)).toBeGreaterThan(wound.before - 1.5);

    await page.evaluate(() => ((window as unknown as Win).recording.playbackRate = 16));
    await expect(options(page)).toHaveCount(4);
    const after = await page.evaluate(() => {
      const { recording, actions } = window as unknown as Win;
      void recording.play().catch(() => {});
      return {
        src: recording.getAttribute("src"),
        loaded: recording.readyState,
        handlers: Object.values(actions).filter(Boolean).length,
      };
    });
    expect(after).toEqual({ src: null, loaded: 0, handlers: 0 });
  });

  test("leaving during a recording says that it can't be played again", async ({ page }) => {
    await startTest(page);
    await page.getByRole("button", { name: "Leave" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).not.toContainText("can’t be played again");
    await dialog.getByRole("button", { name: "Stay" }).click();
    await page.evaluate(() => {
      HTMLMediaElement.prototype.play = ((play) =>
        function (this: HTMLMediaElement) {
          this.addEventListener("playing", () => (this.playbackRate = 0), { once: true });
          return play.call(this);
        })(HTMLMediaElement.prototype.play);
    });
    await playButton(page).click();
    await expect(page.getByText("Playing…")).toBeVisible();
    await page.getByRole("button", { name: "Leave" }).click();
    await expect(dialog).toContainText("Leaving ends the recording, and it can’t be played again.");
  });

  test("a recording heard in another tab isn't played again in this one", async ({ page, context }) => {
    await startTest(page);
    const tab = await context.newPage();
    await speedUpRecordings(tab);
    await tab.goto("/practice/listening");
    await tab.getByRole("button", { name: "Resume the test" }).click();
    await hear(tab);
    await page.evaluate(() => {
      HTMLMediaElement.prototype.play = () => {
        document.title = "It played again";
        return Promise.resolve();
      };
    });
    await playButton(page).click();
    await expect(page.getByText("Played. Now answer the question.")).toBeVisible();
    await expect(page).not.toHaveTitle("It played again");
  });

  test("setting the device's clock during the test changes nothing", async ({ page }) => {
    await page.clock.install();
    await startTest(page);
    const before = await secondsLeft(page);
    await page.clock.setSystemTime(Date.now() + 3_600_000);
    await page.clock.runFor(2_000);
    await hear(page);
    const saved = answerSaved(page);
    await options(page).first().check();
    const [{ answeredAt }] = (await saved).request().postDataJSON().answers;
    expect(Math.abs(Date.parse(answeredAt) - Date.now())).toBeLessThan(30_000);
    expect(before - (await secondsLeft(page))).toBeLessThan(30);
  });

  test("a fault on our side while finishing is said plainly, and there is a way out", async ({ page }) => {
    await startTest(page);
    await skipTo(page, 12);
    await hear(page);
    await options(page).nth(1).check();
    await page.route("**/finish", (route) => route.fulfill({ status: 500, json: { error: "SERVER_ERROR" } }));
    await page.getByRole("button", { name: "See my result" }).click();
    await expect(page.getByText("Something went wrong on our side. Your answers are safe on this device.").first()).toBeVisible();
    await page.getByRole("link", { name: "Go to the home page" }).click();
    await expect(page).toHaveURL("/");
    await page.unroute("**/finish");
    // Coming back finishes the test.
    await page.getByRole("link", { name: "Listening test" }).click();
    await expect(page).toHaveURL(/\/results\//);
  });

  test("a test the server no longer has is said plainly, and a new one can be started", async ({ page }) => {
    await startTest(page);
    await hear(page);
    await page.route(/\/api\/attempts\/.+/, (route) => route.fulfill({ status: 404, json: { error: "NOT_FOUND" } }));
    await options(page).nth(1).check();
    await expect(page.getByText("We can’t find this test any more.").first()).toBeVisible();
    await expect(page.getByText("Another account")).toHaveCount(0);
    const answers = () =>
      page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.includes(":answers:")));
    const before = await answers();
    expect(before).toHaveLength(1);
    await page.getByRole("link", { name: "Start a new test" }).click();
    await page.getByRole("button", { name: "Start the test" }).click();
    await expect(playButton(page)).toBeVisible();
    expect(await answers()).toEqual(before);
  });

  test("the result can be reached when the move to it stalls", async ({ page }) => {
    await startTest(page);
    await skipTo(page, 12);
    await hear(page);
    await page.route(/\/results\/.*_rsc=/, () => {}); // never answered
    await page.getByRole("button", { name: "See my result" }).click();
    await page.getByRole("link", { name: "See your result" }).click();
    await expect(page.getByRole("heading", { name: /of 12$/ })).toBeVisible();
  });

  test("the test works while the page is open when the browser stores nothing", async ({ page }) => {
    await page.addInitScript(() => {
      for (const name of ["localStorage", "sessionStorage"]) {
        Object.defineProperty(window, name, { get: () => { throw new DOMException("Denied", "SecurityError"); } });
      }
    });
    await startTest(page);
    await hear(page);
    const saved = answerSaved(page);
    await options(page).nth(1).check();
    await saved;
    await next(page).click();
    await expect(heading(page, 2)).toBeFocused();
  });

  test("a start that gets no answer is repeated with the same id", async ({ page }) => {
    await signIn(page, newEmail(), "/practice/listening");
    const ids: string[] = [];
    await page.route("**/api/attempts", async (route) => {
      ids.push(route.request().postDataJSON().id);
      // The first one reaches the server, but its response is lost.
      if (ids.length > 1) return route.continue();
      await route.fetch();
      await route.abort();
    });
    await page.getByRole("button", { name: "Start the test" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("We couldn’t start the test");
    await page.getByRole("button", { name: "Start the test" }).click();
    await expect(heading(page, 1)).toBeVisible();
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  test("a recording that is slow to load can be replaced by its transcript", async ({ page }) => {
    await page.clock.install();
    await page.route("**/audio/*", () => {}); // never answered
    await startTest(page);
    await playButton(page).click();
    await expect(page.getByText("Loading…")).toBeVisible();
    await page.clock.runFor(8_000);
    await expect(page.getByText("If you read the transcript, this test gives no listening level.")).toBeVisible();
    await page.getByRole("button", { name: "Read the transcript instead" }).click();
    await expect(page.getByText("Bonjour monsieur, vous désirez ?")).toBeVisible();
    await expect(options(page)).toHaveCount(4);
  });

  test("a recording paused by the phone can be carried on, not restarted", async ({ page }) => {
    await startTest(page);
    await page.evaluate(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        HTMLMediaElement.prototype.play = play;
        // As an incoming call does.
        this.addEventListener("playing", () => this.pause(), { once: true });
        return play.call(this);
      };
    });
    await playButton(page).click();
    await page.getByRole("button", { name: "Carry on with the recording" }).click();
    await expect(options(page)).toHaveCount(4);
  });

  test("screen readers hear of the time only when little is left, and never over a recording", async ({ page }) => {
    await page.clock.install();
    await startTest(page);
    const spoken = page.getByRole("status");
    await expect(spoken).toHaveText("");
    await expect(clock(page)).not.toHaveAttribute("aria-live");
    await page.evaluate(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        (window as unknown as { recording: HTMLMediaElement }).recording = this;
        this.addEventListener("playing", () => (this.playbackRate = 0), { once: true });
        return play.call(this);
      };
    });
    await playButton(page).click();
    await expect(page.getByText("Playing…")).toBeVisible();
    await page.clock.fastForward("10:00");
    await expect.poll(() => secondsLeft(page)).toBeLessThan(60);
    await expect(spoken).toHaveText("");
    await page.evaluate(() => {
      (window as unknown as { recording: HTMLMediaElement }).recording.playbackRate = 16;
    });
    await expect(spoken).toHaveText("1 minute left.");
  });

  test("results: 404 for an unknown or another learner's, and a running test sends back", async ({ page, browser }) => {
    await startTest(page);
    const id = await page.evaluate(() => Object.entries(localStorage).find(([key]) => key.endsWith(":attempt"))![1] as string);
    await page.goto(`/results/${id}`);
    await expect(page).toHaveURL("/practice/listening");
    await expect(heading(page, 1)).toBeVisible();
    const other = await (await browser.newContext()).newPage();
    await signIn(other, newEmail());
    for (const target of [id, "none"]) expect((await other.goto(`/results/${target}`))!.status()).toBe(404);
    await other.context().close();
  });

  test("nothing is loaded from another server", async ({ page }) => {
    const hosts = new Set<string>();
    page.on("request", (request) => void hosts.add(new URL(request.url()).host));
    await page.goto("/");
    await page.waitForLoadState("load");
    expect(await page.evaluate(() => document.fonts.ready.then((fonts) => [...fonts].filter(({ status }) => status === "loaded").length))).toBeGreaterThan(1);
    expect([...hosts]).toEqual(["localhost:3100"]);
  });
});
