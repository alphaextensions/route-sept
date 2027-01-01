import { expect, test, type Page } from "@playwright/test";
import content from "../content/tcf-canada.json" with { type: "json" };
import { checkAccessibility } from "./helpers/accessibility";
import { collectBodies } from "./helpers/bodies";
import { goToPart, ideas, opinion, startCheck } from "./helpers/check";
import { newEmail, signIn } from "./helpers/sign-in";

const interview = content.speaking.interview.find(({ id }) => id === "i3")!;
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const main = (page: Page) => page.getByRole("main");
const question = (page: Page, number: number) => page.getByRole("heading", { name: `Question ${number} of 2` });
const feedback = (page: Page) => page.getByRole("heading", { name: "Your speaking" });
const tips = (page: Page) => page.getByRole("region", { name: "Tips, not a score" }).getByRole("listitem");
const skip = (page: Page) => button(page, "Skip speaking");
const noFeedback = "There is no feedback for this one: nothing was recorded, or we couldn’t measure it.";
const shown = async (page: Page) => (await main(page).innerText()).replaceAll("\u00a0", " ");

type Watched = { silent: boolean; asked: number; tracks: MediaStreamTrack[]; urls: Set<string> };
declare global {
  interface Window {
    watched: Watched;
  }
}

/**
 * Gives the page a microphone that hears a voice, in short words, and keeps count of what the page does with it and
 * with its recordings. Chromium's own stand-in (--use-fake-device-for-media-stream) never answers on some Macs. The
 * recorder and the decoder are the browser's real ones.
 */
const watch = (page: Page) =>
  page.addInitScript(() => {
    const watched: Watched = (window.watched = { silent: false, asked: 0, tracks: [], urls: new Set() });
    navigator.mediaDevices.getUserMedia = async () => {
      watched.asked++;
      const context = new AudioContext();
      const voice = context.createOscillator();
      const words = context.createGain();
      const { stream } = voice.connect(words).connect(context.createMediaStreamDestination()) as MediaStreamAudioDestinationNode;
      for (let time = 0; time < 100; time += 0.6) {
        words.gain.setValueAtTime(watched.silent ? 0 : 0.5, time);
        words.gain.setValueAtTime(0, time + 0.4);
      }
      voice.start();
      watched.tracks.push(...stream.getTracks());
      return stream;
    };
    const make = URL.createObjectURL.bind(URL);
    const free = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (object) => {
      const url = make(object);
      watched.urls.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      watched.urls.delete(url);
      free(url);
    };
  });
const asked = (page: Page) => page.evaluate(() => window.watched.asked);
const microphones = (page: Page) => page.evaluate(() => window.watched.tracks.map(({ readyState }) => readyState));
const addresses = (page: Page) => page.evaluate(() => window.watched.urls.size);

/** Says that the page is in sight, or behind another app or tab. */
const show = (page: Page, visible: boolean) =>
  page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
    document.dispatchEvent(new Event("visibilitychange"));
  }, visible ? "visible" : "hidden");

/** From now on the browser refuses the microphone, for the reason named. */
const refuse = (page: Page, name = "NotAllowedError") =>
  page.addInitScript((reason) => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("", reason));
  }, name);

async function openSpeaking(page: Page, email = newEmail()) {
  await startCheck(page, email);
  await goToPart(page, "speaking");
  await expect(button(page, "Start speaking")).toBeEnabled();
}
async function openQuestion(page: Page, email?: string) {
  await openSpeaking(page, email);
  await button(page, "Start speaking").click();
  await expect(question(page, 1)).toBeFocused();
}
/** Records for this long, in real time: the recorder doesn't follow the clock of a test. */
async function record(page: Page, ms = 2_000, name = "Record") {
  await button(page, name).click();
  await expect(main(page).getByText("Recording", { exact: true })).toBeVisible();
  await page.waitForTimeout(ms);
  await button(page, "Stop").click();
  await expect(main(page).getByText("Your answer is recorded.")).toBeFocused();
}
async function answerAloud(page: Page) {
  await button(page, "Start answering").click();
  await button(page, "Stop").click();
  await expect(main(page).getByText("You answered aloud.")).toBeFocused();
}
/** The body of the request that finishes the part, sent by this action. */
async function sent(page: Page, action: () => Promise<void>): Promise<unknown> {
  const request = page.waitForRequest((candidate) => candidate.url().endsWith("/speaking") && candidate.method() === "POST");
  await action();
  return (await request).postDataJSON();
}

test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(({ page }) => watch(page));

test("the first page says what happens and what is kept, and asks for no microphone", async ({ page }) => {
  await openSpeaking(page);
  await expect(main(page)).toContainText(
    "Your recording stays on this device and is gone when you close the page. We save only how long you spoke and how many long pauses you made.",
  );
  await button(page, "Start speaking").click();
  await expect(question(page, 1)).toBeFocused();
  await expect(main(page).locator("p[lang=fr]")).toHaveText(interview.question);
  expect(await asked(page)).toBe(0);
});

test("the question can be heard as often as the learner likes, and stops for the recording", async ({ page }) => {
  await openQuestion(page);
  const sound = main(page).locator("audio");
  await expect(sound).toHaveAttribute("src", "/audio/i3.mp3");
  const paused = () => sound.evaluate((element: HTMLAudioElement) => element.paused);
  const listen = button(page, "Listen to the question");
  for (let time = 0; time < 2; time++) {
    await listen.click();
    await expect.poll(paused).toBe(false);
    await listen.click();
    await expect.poll(paused).toBe(true);
  }
  await listen.click();
  await expect.poll(paused).toBe(false);
  await button(page, "Record").click();
  await expect(button(page, "Stop")).toBeVisible();
  expect(await paused()).toBe(true);
  await expect(listen).toHaveCount(0);
});

test("a sound that didn't play is said again each time, and forgotten once it plays", async ({ page }) => {
  await page.route("**/audio/i3.mp3", (route) => route.abort());
  await openQuestion(page);
  const status = main(page).getByRole("status");
  // Empty but there, so that a screen reader follows it from the start.
  await expect(status).toHaveText("");
  expect(await status.evaluate((element) => getComputedStyle(element).display)).not.toBe("none");
  await status.evaluate((element) => {
    document.body.dataset.said = "0";
    new MutationObserver(() => {
      if (element.textContent) document.body.dataset.said = String(Number(document.body.dataset.said) + 1);
    }).observe(element, { childList: true });
  });
  for (const times of ["1", "2"]) {
    await button(page, "Listen to the question").click();
    await expect(page.locator("body")).toHaveAttribute("data-said", times);
    await expect(status).toHaveText("The sound didn’t play. You can try again.");
  }
  await page.unroute("**/audio/i3.mp3");
  await button(page, "Listen to the question").click();
  await expect.poll(() => main(page).locator("audio").evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(0);
  await expect(status).toHaveText("");
});

test("record, play back, record again, go on to the second question", async ({ page }) => {
  await openQuestion(page);
  await button(page, "Record").click();
  await expect(main(page).getByRole("timer")).toHaveText(/0:4\d/);
  // The same button, so the focus stays and nothing has to be read out.
  await expect(button(page, "Stop")).toBeFocused();
  expect(await microphones(page)).toEqual(["live"]);
  await expect(main(page).locator("[role=status], [role=alert]").filter({ hasText: /\S/ })).toHaveCount(0);
  await page.waitForTimeout(2_000);
  await button(page, "Stop").click();
  await expect(main(page).getByText("Your answer is recorded.")).toBeFocused();
  expect(await microphones(page)).toEqual(["ended"]);

  const mine = main(page).locator("audio").last();
  await expect(mine).toHaveAttribute("src", /^blob:/);
  const first = await mine.getAttribute("src");
  await button(page, "Play my recording").click();
  await expect.poll(() => mine.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(0);

  await record(page, 2_000, "Record again");
  expect(await mine.getAttribute("src")).not.toBe(first);
  expect(await microphones(page)).toEqual(["ended", "ended"]);
  expect(await addresses(page)).toBe(1);
  await button(page, "Go on to question 2").click();
  await expect(question(page, 2)).toBeFocused();
  await expect(main(page).locator("p[lang=fr]")).toHaveText(/^À votre avis/);
  await expect(main(page).locator("audio")).toHaveAttribute("src", "/audio/t1.mp3");
  await expect.poll(() => addresses(page)).toBe(0);
});

test("a recording stops by itself at the limit", async ({ page }) => {
  await page.clock.install();
  await openQuestion(page);
  await button(page, "Record").click();
  await expect(button(page, "Stop")).toBeVisible();
  await page.waitForTimeout(2_000);
  await page.clock.runFor(41_000);
  await expect(button(page, "Stop")).toBeVisible();
  await page.clock.runFor(3_000);
  await expect(main(page).getByText("The 45 seconds are up. Your answer is recorded.")).toBeFocused();
  expect(await microphones(page)).toEqual(["ended"]);
});

test("the second question gives 30 seconds to prepare, which can be cut short", async ({ page }) => {
  await page.clock.install();
  await openQuestion(page);
  await button(page, "Record").click();
  await button(page, "Stop").click();
  await button(page, "Go on to question 2").click();
  await expect(main(page)).toContainText("Time to prepare");
  await expect(main(page).getByRole("timer")).toHaveText(/0:(30|2\d)/);
  await button(page, "Record").click();
  await expect(main(page).getByText("Recording", { exact: true })).toBeVisible();
  await expect(main(page)).not.toContainText("Time to prepare");
  await expect(main(page).getByRole("timer")).toHaveText(/1:(30|2\d)/);
  await page.waitForTimeout(2_000);
  await page.clock.runFor(91_000);
  await expect(main(page).getByText("The 90 seconds are up. Your answer is recorded.")).toBeFocused();
});

test("when the time to prepare is over, the learner still chooses when to record", async ({ page }) => {
  await page.clock.install();
  await refuse(page);
  await openQuestion(page);
  await button(page, "Record").click();
  await answerAloud(page);
  await button(page, "Go on to question 2").click();
  await page.clock.runFor(31_000);
  await expect(main(page).getByRole("status")).toHaveText("Your time to prepare is over. Start when you are ready.");
  await expect(main(page).getByRole("timer")).toHaveCount(0);
  await expect(button(page, "Start answering")).toBeVisible();
});

for (const [kind, silent, ms] of [["silent", true, 2_500], ["instantly stopped", false, 0]] as const) {
  test(`a ${kind} recording can't be measured: the learner hears so in time, and can go on`, async ({ page }) => {
    await openQuestion(page);
    await page.evaluate((value) => void (window.watched.silent = value), silent);
    for (const next of ["Go on to question 2", "Finish speaking"]) {
      await button(page, "Record").click();
      await expect(button(page, "Stop")).toBeVisible();
      await page.waitForTimeout(ms);
      await button(page, "Stop").click();
      await expect(main(page).getByText("We couldn’t measure this one. You can record it again or go on.")).toBeFocused();
      await expect(button(page, "Record again")).toBeVisible();
      if (next === "Finish speaking") break;
      await button(page, next).click();
    }
    expect(await sent(page, () => button(page, "Finish speaking").click())).toEqual({ skipped: false, i3: null, t1: null });
    await expect(tips(page)).toHaveText([`Question 1: ${noFeedback}`, `Question 2: ${noFeedback}`]);
  });
}

test("a page out of sight stops the recording and keeps what was said", async ({ page }) => {
  await openQuestion(page);
  await button(page, "Record").click();
  await expect(button(page, "Stop")).toBeVisible();
  await page.waitForTimeout(2_000);
  await show(page, false);
  await expect.poll(() => microphones(page)).toEqual(["ended"]);
  await show(page, true);
  await expect(main(page).getByText("The recording stopped when this page was out of sight. Your answer is recorded.")).toBeFocused();
  await expect(button(page, "Play my recording")).toBeVisible();
});

test("a question for the microphone that hides the page doesn't stop the recording, unless the page stays hidden", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const ask = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      await new Promise((allow) => addEventListener("allow", allow, { once: true }));
      return ask(constraints);
    };
  });
  await openQuestion(page);
  await button(page, "Record").click();
  await show(page, false);
  await expect(button(page, "Waiting for the microphone…")).toBeVisible();
  await page.evaluate(() => dispatchEvent(new Event("allow")));
  await expect(button(page, "Stop")).toBeVisible();
  await show(page, true);
  await page.clock.runFor(5_000);
  await expect(button(page, "Stop")).toBeVisible();
  expect(await microphones(page)).toEqual(["live"]);

  await button(page, "Stop").click();
  await button(page, "Record again").click();
  await show(page, false);
  await page.evaluate(() => dispatchEvent(new Event("allow")));
  await expect(button(page, "Stop")).toBeVisible();
  await page.clock.runFor(5_000);
  await expect.poll(() => microphones(page)).toEqual(["ended", "ended"]);
});

test("no recording is sent or stored, only the numbers", async ({ page }) => {
  await openSpeaking(page);
  const stored = () =>
    page.evaluate(async () => ({
      local: { ...localStorage },
      session: { ...sessionStorage },
      databases: await indexedDB.databases(),
      caches: await caches.keys(),
    }));
  const before = await stored();
  const requests: { url: string; type: string; body: string }[] = [];
  page.on("request", (request) => {
    // Playing a recording back reads it from this page's memory.
    if (request.url().startsWith("blob:")) return;
    const type = request.headers()["content-type"] ?? "";
    requests.push({ url: request.url(), type, body: request.postDataBuffer()?.toString("latin1") ?? "" });
  });
  await button(page, "Start speaking").click();
  await record(page, 2_500);
  await button(page, "Play my recording").click();
  await button(page, "Go on to question 2").click();
  await record(page, 2_500);
  const body = await sent(page, () => button(page, "Finish speaking").click());
  await expect(feedback(page)).toBeFocused();

  const speech = { seconds: expect.any(Number), pauses: expect.any(Number) };
  expect(body).toEqual({ skipped: false, i3: speech, t1: speech });
  const withBody = requests.filter(({ body }) => body);
  expect(withBody.map(({ url }) => new URL(url).pathname)).toEqual([expect.stringMatching(/^\/api\/checks\/[0-9a-f-]{36}\/speaking$/)]);
  expect(withBody[0].body).toBe(JSON.stringify(body));
  for (const { type } of requests) expect(type).not.toMatch(/audio|video|multipart|octet/);
  expect(await stored()).toEqual(before);
});

test("ideas for and against are in no response or page before the end", async ({ page }) => {
  await refuse(page);
  const received = collectBodies(page);
  await openQuestion(page);
  await button(page, "Record").click();
  await answerAloud(page);
  await button(page, "Go on to question 2").click();
  await answerAloud(page);
  const bodies = await received();
  expect(bodies.map(({ request }) => request)).toContain("GET /start/speaking");
  const scripts = await page.evaluate(() => [...document.scripts].map(({ src }) => src).filter(Boolean));
  expect(scripts.length).toBeGreaterThan(0);
  for (const src of scripts) bodies.push({ request: src, text: await (await page.request.get(src)).text() });
  for (const { request, text } of bodies) for (const idea of ideas) expect(text, request).not.toContain(idea);

  // The same search does find them once they may be seen.
  await button(page, "Finish speaking").click();
  await expect(feedback(page)).toBeVisible();
  const after = await received();
  for (const idea of ideas) {
    expect(after.at(-1)!.text).toContain(idea);
    expect(after.slice(0, -1).some(({ text }) => text.includes(idea))).toBe(true);
  }
});

test("the feedback shows speaking time for each question, and is the same on another device", async ({ page, browser }) => {
  const email = newEmail();
  await openQuestion(page, email);
  await record(page, 2_500);
  await button(page, "Go on to question 2").click();
  await record(page, 3_500);
  const body = (await sent(page, () => button(page, "Finish speaking").click())) as Record<"i3" | "t1", { seconds: number }>;
  await expect(feedback(page)).toBeFocused();
  await expect(tips(page)).toHaveText([
    `Question 1: You spoke for about ${body.i3.seconds} of 45 seconds.`,
    `Question 2: You spoke for about ${body.t1.seconds} of 90 seconds.`,
  ]);
  const text = await shown(page);
  expect(text).toContain("Not scored");
  expect(text).toContain("They look at how long you spoke, not the quality of your French.");
  expect(text).not.toMatch(/NCLC|well done|correct/i);
  await expect(main(page).locator("dd[lang=fr]")).toHaveText([opinion.for, opinion.against]);
  await expect(page.getByRole("link", { name: "See my result" })).toHaveAttribute("href", "/start");

  const second = await browser.newContext();
  const phone = await second.newPage();
  await signIn(phone, email, "/start/speaking");
  await expect(feedback(phone)).toBeVisible();
  expect(await shown(phone)).toBe(text);
  await second.close();
});

test("leaving the page switches the microphone off", async ({ page }) => {
  await openQuestion(page);
  await button(page, "Record").click();
  await expect(button(page, "Stop")).toBeVisible();
  expect(await microphones(page)).toEqual(["live"]);
  // Within the site, the window stays.
  await page.getByRole("link", { name: "Your progress" }).click();
  await expect(page).toHaveURL("/progress");
  expect(await microphones(page)).toEqual(["ended"]);
  expect(await addresses(page)).toBe(0);

  // A page put away, which the browser may bring back: it starts again from the beginning.
  await page.goto("/start/speaking");
  await button(page, "Start speaking").click();
  await button(page, "Record").click();
  await expect(button(page, "Stop")).toBeVisible();
  expect(await page.evaluate(() => (dispatchEvent(new Event("pagehide")), window.watched.tracks.map(({ readyState }) => readyState)))).toEqual(["ended"]);
  await expect(button(page, "Start speaking")).toBeVisible();
});

test("a microphone allowed only after the page was left goes off at once", async ({ page }) => {
  await page.addInitScript(() => {
    const ask = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      await new Promise((allow) => addEventListener("allow", allow, { once: true }));
      return ask(constraints);
    };
  });
  await openQuestion(page);
  await button(page, "Record").click();
  await expect(button(page, "Waiting for the microphone…")).toBeFocused();
  await page.getByRole("link", { name: "Your progress" }).click();
  await expect(page).toHaveURL("/progress");
  await page.evaluate(() => dispatchEvent(new Event("allow")));
  await expect.poll(() => microphones(page)).toEqual(["ended"]);
});

test("a reload starts speaking again from the first question", async ({ page }) => {
  await openQuestion(page);
  await record(page);
  await button(page, "Go on to question 2").click();
  await expect(question(page, 2)).toBeVisible();
  await page.reload();
  await button(page, "Start speaking").click();
  await expect(question(page, 1)).toBeVisible();
});

test("refusing it lets the learner answer aloud and finish", async ({ page }) => {
  await page.clock.install();
  await refuse(page);
  await openQuestion(page);
  await button(page, "Record").click();
  const note = main(page).getByText("We can’t use your microphone");
  await expect(note).toBeFocused();
  await expect(main(page)).toContainText("allow the microphone for this site");
  await expect(main(page)).toContainText("no playback and no feedback");
  await button(page, "Start answering").click();
  await expect(button(page, "Stop")).toBeFocused();
  await expect(main(page).getByRole("timer")).toHaveText(/0:4\d/);
  await page.clock.runFor(46_000);
  await expect(main(page).getByText("The 45 seconds are up.")).toBeFocused();
  await expect(button(page, "Play my recording")).toHaveCount(0);
  await button(page, "Go on to question 2").click();
  await expect(note).toBeVisible();
  await answerAloud(page);
  expect(await sent(page, () => button(page, "Finish speaking").click())).toEqual({ skipped: false, i3: null, t1: null });
  await expect(feedback(page)).toBeFocused();
  await expect(tips(page)).toHaveText([`Question 1: ${noFeedback}`, `Question 2: ${noFeedback}`]);
});

test("a browser that never answers doesn't hold the learner up", async ({ page }) => {
  await page.addInitScript(() => {
    const ask = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      await new Promise((allow) => addEventListener("allow", allow, { once: true }));
      return ask(constraints);
    };
  });
  await openQuestion(page);
  await button(page, "Record").click();
  await button(page, "Go on without it").click();
  await expect(main(page).getByText("We can’t use your microphone")).toBeFocused();
  // An answer that comes after all starts no recording.
  await page.evaluate(() => dispatchEvent(new Event("allow")));
  await expect.poll(() => microphones(page)).toEqual(["ended"]);
  await expect(button(page, "Start answering")).toBeVisible();
});

test("trying the microphone again keeps the answer given aloud", async ({ page }) => {
  await refuse(page);
  await openQuestion(page);
  await button(page, "Record").click();
  await answerAloud(page);
  await button(page, "Try the microphone again").click();
  await expect(main(page).getByText("We can’t use your microphone. You can still go on with the answer you gave aloud.")).toBeFocused();
  await expect(button(page, "Answer again")).toBeVisible();
  await button(page, "Go on to question 2").click();
  await expect(question(page, 2)).toBeFocused();
});

test("a microphone allowed after all can be used at once", async ({ page }) => {
  await page.addInitScript(() => {
    const ask = navigator.mediaDevices.getUserMedia;
    let refused = false;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (refused) return ask(constraints);
      refused = true;
      throw new DOMException("", "NotAllowedError");
    };
  });
  await openQuestion(page);
  await button(page, "Record").click();
  await record(page, 2_000, "Try the microphone again");
  await expect(button(page, "Play my recording")).toBeVisible();
});

test("a microphone lost before recording again keeps the recording there is", async ({ page }) => {
  await openQuestion(page);
  await record(page);
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("", "NotFoundError"));
  });
  await button(page, "Record again").click();
  await expect(main(page).getByText("We can’t use your microphone now. Your last recording is still here.")).toBeFocused();
  await button(page, "Play my recording").click();
  await expect(button(page, "Go on to question 2")).toBeVisible();
});

test("a browser that can't record says so, and the learner answers aloud", async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, "MediaRecorder"));
  await openQuestion(page);
  await button(page, "Record").click();
  await expect(main(page).getByText("This browser can’t record here")).toBeFocused();
  await expect(button(page, "Try the microphone again")).toHaveCount(0);
  await answerAloud(page);
  expect(await asked(page)).toBe(0);
});

test('"Skip speaking" is always there and gives "Skipped"', async ({ page, browser }) => {
  const email = newEmail();
  await openSpeaking(page, email);
  await expect(skip(page)).toBeEnabled();
  await button(page, "Start speaking").click();
  await expect(skip(page)).toBeEnabled();
  await button(page, "Record").click();
  await expect(button(page, "Stop")).toBeVisible();
  await expect(skip(page)).toBeEnabled();
  await button(page, "Stop").click();
  await expect(button(page, "Record again")).toBeVisible();
  await expect(skip(page)).toBeEnabled();
  await button(page, "Record again").click();
  await expect(button(page, "Stop")).toBeVisible();

  await skip(page).click();
  const dialog = page.getByRole("dialog", { name: "Skip speaking?" });
  await dialog.getByRole("button", { name: "Stay" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(button(page, "Stop")).toBeVisible();
  await skip(page).click();
  expect(await sent(page, () => dialog.getByRole("button", { name: "Skip this part" }).click())).toEqual({ skipped: true });
  await expect(feedback(page)).toBeFocused();
  expect(await microphones(page)).toEqual(["ended", "ended"]);
  await expect(main(page).getByText("Skipped", { exact: true })).toBeVisible();
  await expect(tips(page)).toHaveCount(0);

  const second = await browser.newContext();
  const phone = await second.newPage();
  await signIn(phone, email, "/start/speaking");
  await expect(main(phone).getByText("Skipped", { exact: true })).toBeVisible();
  await second.close();
});

test("a failed finish keeps the numbers, and works once back online", async ({ page, context }) => {
  await openQuestion(page);
  await record(page, 2_500);
  await button(page, "Go on to question 2").click();
  await record(page, 2_500);
  await context.setOffline(true);
  const first = await sent(page, () => button(page, "Finish speaking").click());
  const alert = main(page).getByRole("alert");
  await expect(alert).toContainText("We couldn’t confirm that this part is finished");
  await expect(button(page, "Play my recording")).toBeVisible();
  await context.setOffline(false);
  expect(await sent(page, () => button(page, "Finish speaking").click())).toEqual(first);
  await expect(feedback(page)).toBeFocused();
});

test("finished in another tab: this one moves on to the feedback there is", async ({ page }) => {
  await refuse(page);
  await openQuestion(page);
  const other = await page.context().newPage();
  await other.goto("/start/speaking");
  await skip(other).click();
  await other.getByRole("button", { name: "Skip this part" }).click();
  await expect(feedback(other)).toBeVisible();
  await button(page, "Record").click();
  await answerAloud(page);
  await button(page, "Go on to question 2").click();
  await answerAloud(page);
  await button(page, "Finish speaking").click();
  await expect(feedback(page)).toBeFocused();
  await expect(main(page).getByText("Skipped", { exact: true })).toBeVisible();
});

test("signed out, or with another account signed in, the learner is told before anything is lost", async ({ page }) => {
  await openSpeaking(page);
  await page.context().clearCookies();
  await skip(page).click();
  await page.getByRole("button", { name: "Skip this part" }).click();
  const alert = main(page).getByRole("alert");
  await expect(alert).toContainText("You are signed out");
  await expect(alert.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/sign-in?next=%2Fstart%2Fspeaking");
  const other = await page.context().newPage();
  await signIn(other, newEmail(), "/start");
  await skip(page).click();
  await page.getByRole("button", { name: "Skip this part" }).click();
  await expect(alert).toContainText("Another account is signed in now");
  await expect(alert.getByRole("link", { name: "Continue with the account that is signed in" })).toHaveAttribute("href", "/start/speaking");
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("no accessibility violations in each state", async ({ page }) => {
      test.slow();
      const check = async (state: string) => {
        await checkAccessibility(page, state);
        const small = await main(page).locator("button:visible, a:visible").evaluateAll((controls) =>
          controls.filter((control) => control.getBoundingClientRect().height < 44).map(({ textContent }) => textContent),
        );
        expect(small, `${state}: smaller than 44 px`).toEqual([]);
      };
      await openSpeaking(page);
      await check("first page");
      await button(page, "Start speaking").click();
      await check("question 1");
      await button(page, "Record").click();
      await expect(button(page, "Stop")).toBeVisible();
      await check("recording");
      await skip(page).click();
      await check("skip dialog");
      await page.keyboard.press("Escape");
      await button(page, "Stop").click();
      await expect(button(page, "Play my recording")).toBeVisible();
      await check("recorded");
      await button(page, "Go on to question 2").click();
      await check("question 2, preparing");
      await page.evaluate(() => {
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("", "NotAllowedError"));
      });
      await button(page, "Record").click();
      await expect(button(page, "Start answering")).toBeVisible();
      await check("no microphone");
      await button(page, "Start answering").click();
      await check("answering aloud");
      await button(page, "Stop").click();
      await check("answered aloud");
      await page.route("**/api/checks/**", (route) => route.abort());
      await button(page, "Finish speaking").click();
      await expect(main(page).getByRole("alert")).toContainText("couldn’t confirm");
      await check("not sent");
      await page.unroute("**/api/checks/**");
      await button(page, "Finish speaking").click();
      await expect(feedback(page)).toBeVisible();
      await check("feedback");
    });
  });
}
