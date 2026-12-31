import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import outline from "../content/course/course.json" with { type: "json" };
import { checkAccessibility } from "./helpers/accessibility";
import { collectBodies, probe } from "./helpers/bodies";
import {
  button, expectExaminerInView, finishLesson, giveAnswer, isSpeaking, lessonFile, openStep, passStep, place, premiumLearner, result, spoken, stepTitle, useMicrophone, useVoices,
} from "./helpers/course";
import { answersOf, cardsOf, endPremium, givePremium, reportsOf, setStaff, textOf } from "./helpers/database";
import { newEmail, onSecondDevice, signIn } from "./helpers/sign-in";

const FREE = "m01-l1";
const PREMIUM = "m02-l1";
/** Lessons and checkpoints. */
const COUNT = outline.modules.length * 5;
const main = (page: Page) => page.getByRole("main");
/** At the top of the lesson. A writing step says it at the text too. */
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
const status = (page: Page, text: string) => expect(main(page).getByRole("status").filter({ hasText: text })).toBeVisible();

async function learner(page: Page, path = `/learn/${FREE}`) {
  const email = newEmail();
  await signIn(page, email, path);
  return email;
}

test.use({ viewport: { width: 390, height: 844 } });

/** For use in a RegExp. */
const literal = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");

test.describe("the course page", () => {
  test("lists every module with their lessons and one way on", async ({ page }) => {
    await learner(page, "/learn");
    await expect(main(page).getByRole("heading", { level: 2 })).toHaveCount(outline.modules.length);
    await expect(main(page)).toContainText(`0 of ${COUNT} done`);
    await expect(page.getByRole("link", { name: "Start", exact: true })).toHaveAttribute("href", `/learn/${FREE}`);
    // The first module is open, and the others open by a press.
    const first = page.getByRole("link", { name: outline.modules[0].lessons[0].title });
    await expect(first).toContainText(`About ${lessonFile(FREE).minutes} minutes`);
    const premium = page.getByRole("link", { name: outline.modules[1].lessons[0].title });
    await expect(premium).toBeHidden();
    await main(page).getByRole("heading", { name: outline.modules[1].title }).click();
    await expect(premium).toContainText("Premium");
  });

  test("asks a visitor to sign in, then comes back", async ({ page }) => {
    await page.goto(`/learn/${FREE}`);
    await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(`/learn/${FREE}`)}`);
  });

  test("an unknown lesson is not found", async ({ page }) => {
    await learner(page, "/learn");
    expect((await page.goto("/learn/m99-l1"))?.status()).toBe(404);
  });
});

test("a free learner finishes the first lesson, and the course page shows it", async ({ page }) => {
  test.setTimeout(90_000);
  await useVoices(page, ["fr-CA"]);
  const email = await learner(page);
  await finishLesson(page, FREE, [1]);
  const markedSteps = 11;
  await expect(stepTitle(page)).toHaveText("Lesson done");
  await expect(stepTitle(page)).toBeFocused();
  await expect(main(page)).toContainText(`${markedSteps - 1} of ${markedSteps} right first time`);
  // The step that was missed can be opened from here.
  await expect(page.getByRole("region", { name: "Steps to look at again" }).getByRole("button")).toHaveCount(1);
  const phrases = page.getByRole("region", { name: "Phrases to keep" });
  await expect(phrases.getByRole("listitem")).toHaveCount(lessonFile(FREE).phrases.length);
  await expect(page.getByRole("link", { name: "Go on to the next lesson" })).toHaveAttribute("href", "/learn/m01-l2");
  await saved(page);
  expect(cardsOf(email)).toBe(lessonFile(FREE).phrases.length);
  await checkAccessibility(page, "the end of a lesson");

  await page.getByRole("link", { name: "Back to the course" }).click();
  await expect(main(page)).toContainText(`1 of ${COUNT} done`);
  await expect(page.getByRole("link", { name: outline.modules[0].lessons[0].title })).toContainText("Done: 10 of 11 right first time");
  await expect(page.getByRole("link", { name: "Continue", exact: true })).toHaveAttribute("href", "/learn/m01-l2");
});

test.describe("premium", () => {
  /** Everything of a lesson that would give it away, in a form to search for. */
  const secrets = (id: string) => {
    const { steps, phrases } = lessonFile(id);
    const texts = steps.flatMap((step) => [
      ..."why" in step && step.why ? [step.why] : [],
      ..."body" in step ? step.body : [],
      ..."options" in step ? step.options : [],
      ..."script" in step ? step.script.map(({ text }) => text) : [],
    ]);
    // Short pieces are found anywhere.
    return [...texts, ...phrases.map(({ en }) => en)].map(probe).filter((text) => text.length > 18);
  };
  const everything = ["/"];

  test("a locked lesson sends nothing of itself, in the page, its scripts, the course page or the API", async ({ page }) => {
    const email = await learner(page, "/learn");
    const read = collectBodies(page, everything);
    /** A body is gone once the page is left, so this comes before every new page. */
    const bodies = async () => {
      await page.waitForLoadState("networkidle");
      return read();
    };
    const wanted = secrets(PREMIUM);
    expect(wanted.length).toBeGreaterThan(20);
    await bodies();
    await page.reload();
    await main(page).getByRole("heading", { name: outline.modules[1].title }).click();
    await page.getByRole("link", { name: outline.modules[1].lessons[0].title }).hover();
    await page.getByRole("link", { name: outline.modules[1].lessons[0].title }).click();
    await expect(main(page)).toContainText("This lesson is part of premium.");
    await expect(page.getByRole("link", { name: "See what premium adds" })).toHaveAttribute("href", "/pricing");
    await checkAccessibility(page, "a locked lesson");
    const sent = await bodies();
    await page.goto(`/learn/${PREMIUM}`);
    await expect(main(page)).toContainText("This lesson is part of premium.");
    const statuses = await page.evaluate(async (id) => {
      const send = (path: string, method: string, body: object) => fetch(`/api/course/${id}/${path}`, { method, body: JSON.stringify(body) });
      const today = new Date().toISOString().slice(0, 10);
      const answers = [
        await send("progress", "PUT", { run: 1, step: 0, answers: {}, done: false, today }),
        await send("progress", "POST", { run: 1 }),
        await send("report", "POST", { stepId: "e1", note: "" }),
        await fetch(`/learn/${id}`, { headers: { RSC: "1" } }),
      ];
      // An answer that isn't read stays open.
      await Promise.all(answers.map((answer) => answer.text()));
      return answers.map(({ status }) => status);
    }, PREMIUM);
    expect(statuses.slice(0, 3)).toEqual([403, 403, 403]);

    sent.push(...(await bodies()));
    expect(sent.some(({ request }) => request.includes("/_next/static/"))).toBe(true);
    for (const { request, text } of sent) expect(wanted.filter((secret) => text.includes(secret)), request).toEqual([]);

    // The same search finds them once the learner has premium.
    givePremium(email);
    await page.goto(`/learn/${PREMIUM}`);
    await expect(place(page, 1, lessonFile(PREMIUM).steps.length)).toBeVisible();
    const all = (await bodies()).map(({ text }) => text).join("\n");
    expect(wanted.filter((secret) => !all.includes(secret))).toEqual([]);
    // One lesson at a time.
    expect(secrets("m02-l2").filter((secret) => all.includes(secret))).toEqual([]);
  });

  test("a premium learner sees no locks, and a lesson locks again when premium ends", async ({ page }) => {
    const email = await premiumLearner(page);
    await expect(main(page).getByText("Premium")).toHaveCount(0);
    await page.goto(`/learn/${PREMIUM}`);
    await expect(place(page, 1, lessonFile(PREMIUM).steps.length)).toBeVisible();
    endPremium(email);
    await button(page, "Continue").click();
    await status(page, "This lesson isn’t open to you any more");
    await page.reload();
    await expect(main(page)).toContainText("This lesson is part of premium.");
  });
});

test.describe("each kind of step", () => {
  const steps = [
    [FREE, "c1"], [FREE, "g1"], [FREE, "o1"], [FREE, "m1"], [FREE, "m2"], [FREE, "d1"], [FREE, "r1"], ["m01-l4", "l1"],
  ] as const;
  for (const [lessonId, stepId] of steps) {
    test(`${lessonId} ${stepId}: wrong, explained, tried again, right`, async ({ page }) => {
      await useVoices(page, ["fr-CA"]);
      await learner(page, "/learn");
      const step = await openStep(page, lessonId, stepId);
      if (step.type === "listen") {
        await button(page, "Play the recording").click();
        await expect(button(page, "Play again")).toBeVisible();
      }
      // With nothing to check yet, it says what to do. The button looks disabled but can be pressed.
      await button(page, "Check").press("Enter");
      await status(page, "first.");
      await checkAccessibility(page, `${step.type}, open`);
      await giveAnswerAfterPlaying(page, step, false);
      await expect(result(page)).toBeFocused();
      await expect(result(page)).toHaveAccessibleName("Not yet");
      const why = "why" in step && step.why;
      if (why) await expect(result(page)).toContainText(why.split("«")[0].trim());
      await checkAccessibility(page, `${step.type}, answered wrong`);
      await button(page, "Try again").click();
      await expect(result(page)).toHaveCount(0);
      // The learner goes on from the question, whatever has the button for it.
      await expect(main(page).locator(":focus")).toHaveCount(1);
      if (["choice", "read", "listen"].includes(step.type)) await expect(main(page).getByRole("radio").first()).toBeFocused();
      if (step.type === "match") {
        // Nothing was right, so the first one is open again.
        await expect(page.locator("[aria-expanded=true]")).toBeFocused();
      }
      await giveAnswerAfterPlaying(page, step, true);
      await checkAccessibility(page, `${step.type}, answered right`);
      await expect(button(page, "Try again")).toHaveCount(0);
      await button(page, "Continue").click();
      await expect(result(page)).toHaveCount(0);
      await expect(stepTitle(page)).toBeFocused();
    });
  }
  /** The recording has been played already. */
  async function giveAnswerAfterPlaying(page: Page, step: Parameters<typeof giveAnswer>[1], right: boolean) {
    if (step.type !== "listen") return giveAnswer(page, step, right);
    await main(page).getByRole("radio", { name: step.options[right ? 0 : 1], exact: true }).check();
    await button(page, "Check").click();
    await expect(result(page).getByRole("heading")).toHaveText(right ? "Right" : "Not yet");
  }

  const SENTENCE = "Pendant l'écoute, je ne peux pas revenir en arrière.";
  const UNACCENTED = "Pendant l'ecoute je ne peux pas revenir en arriere";
  test("accents that are missing can be corrected once, and the first try still counts", async ({ page }) => {
    await useVoices(page, ["fr-CA"]);
    const email = await learner(page, "/learn");
    await openStep(page, FREE, "d1");
    const box = page.getByRole("textbox", { name: "What you hear" });
    await box.fill(UNACCENTED);
    await button(page, "Check").click();
    await status(page, "Almost. Only the accents or special letters are not right yet.");
    await expect(result(page)).toHaveCount(0);
    await expect(main(page)).not.toContainText("écoute");
    await expect(box).toBeFocused();
    await expect(box).toHaveValue(UNACCENTED);
    await checkAccessibility(page, "a slip with accents");
    expect(answersOf(email, FREE)).toEqual({});
    // Loading the page again gives no second chance, but takes nothing away either.
    await page.reload();
    await status(page, "Almost.");
    await expect(box).toHaveAccessibleDescription(/^Almost\./);
    await box.fill(SENTENCE);
    await page.keyboard.press("Enter");
    await expect(result(page)).toHaveAccessibleName("Right");
    await expect.poll(() => answersOf(email, FREE)).toEqual({ d1: { right: true, tries: 1 } });
  });

  test("a second slip with accents on the same step is wrong, also after a reload", async ({ page }) => {
    await useVoices(page, ["fr-CA"]);
    const email = await learner(page, "/learn");
    await openStep(page, "m01-l4", "g1");
    const step = lessonFile("m01-l4").steps.find(({ id }) => id === "g1")!;
    if (step.type !== "gap") throw new Error("Not a gap step");
    const slip = "finalément"; // for "finalement"
    const box = page.getByRole("textbox", { name: "Missing word or words" });
    await box.fill(slip);
    await button(page, "Check").click();
    await status(page, "Almost.");
    await page.reload();
    await box.fill(slip);
    await button(page, "Check").click();
    await expect(result(page)).toHaveAccessibleName("Not yet");
    await expect(result(page)).toContainText("Only the accents or special letters differ.");
    await expect(result(page)).toContainText(step.answers[0]);
    await expect.poll(() => answersOf(email, "m01-l4")).toEqual({ g1: { right: false, tries: 1 } });
  });

  test("a match can change until it is checked: taken from another item, or cleared, by tap and by keyboard", async ({ page }) => {
    const email = await learner(page, "/learn");
    const step = await openStep(page, FREE, "m1");
    if (step.type !== "match") throw new Error("Not a match step");
    const { pairs } = step;
    const row = (i: number) => page.getByRole("button", { name: new RegExp(`^${literal(pairs[i].left)}`) });
    const choices = (i: number) => main(page).locator("li").filter({ has: row(i) }).getByRole("listitem").getByRole("button");
    // Everything one place off, so nothing is right.
    for (let i = 0; i < pairs.length; i++) {
      await expect(row(i)).toHaveAttribute("aria-expanded", "true");
      await choices(i).filter({ hasText: pairs[(i + 1) % pairs.length].right }).click();
    }
    await expect(button(page, "Check")).toBeFocused();
    // By tap: the first item takes its answer from the last one, which opens because it is empty now.
    await row(0).click();
    const taken = choices(0).filter({ hasText: pairs[0].right });
    await expect(taken).toContainText(`Now with: ${pairs.at(-1)!.left}`);
    await checkAccessibility(page, "a match being changed");
    await taken.click();
    await expect(row(pairs.length - 1)).toBeFocused();
    await expect(row(pairs.length - 1)).not.toContainText(pairs[0].right);
    // By keyboard: the second one is cleared, then answered.
    await row(1).focus();
    await page.keyboard.press("Enter");
    await main(page).getByRole("button", { name: "Clear this answer" }).focus();
    await page.keyboard.press("Enter");
    await expect(row(1)).toBeFocused();
    await expect(row(1)).toHaveAccessibleName(pairs[1].left);
    for (let i = 1; i < pairs.length; i++) {
      if ((await row(i).getAttribute("aria-expanded")) === "false") await row(i).press("Enter");
      await choices(i).filter({ hasText: pairs[i].right }).press("Enter");
    }
    await button(page, "Check").press("Enter");
    await expect(result(page)).toHaveAccessibleName("Right");
    await expect.poll(() => answersOf(email, FREE)).toEqual({ m1: { right: true, tries: 1 } });
  });

  test("an extra word in a dictation has its own message", async ({ page }) => {
    await useVoices(page, ["fr-CA"]);
    await learner(page, "/learn");
    await openStep(page, FREE, "d1");
    await page.getByRole("textbox", { name: "What you hear" }).fill("Pendant l'écoute, je ne peux pas revenir en arrière du tout");
    await button(page, "Check").click();
    await expect(result(page)).toContainText("Every word is there, but you typed something extra.");
  });

  test("a recording is heard once, then the question, and its text comes after the answer", async ({ page }) => {
    await useVoices(page, ["en-US", "fr-FR", "fr-CA"], { slow: true });
    await learner(page, "/learn");
    const step = await openStep(page, "m01-l4", "l1");
    if (step.type !== "listen") throw new Error("Not a listening step");
    const text = step.script[0].text.slice(0, 20);
    await expect(button(page, "Play the recording")).toHaveAttribute("aria-pressed", "false");
    await button(page, "Play the recording").click();
    expect(await isSpeaking(page)).toBe(true);
    await expect(button(page, "Play the recording")).toHaveAttribute("aria-pressed", "true");
    // The answers are in sight while it plays; the question isn't, and nothing can be checked.
    await expect(main(page).getByRole("radio")).toHaveCount(4);
    await expect(main(page)).not.toContainText(step.question);
    await expect(button(page, "Check")).toHaveCount(0);
    await expect(main(page)).not.toContainText(text);
    // Only French is read, and leaving the step ends it.
    expect(step.script[0].text).toContain((await spoken(page))[0]);
    await button(page, "Previous step").click();
    expect(await isSpeaking(page)).toBe(false);

    await button(page, "Back to where I was").click();
    await button(page, "Play the recording").click();
    // Pressed again, it stops.
    await button(page, "Play the recording").click();
    await expect(main(page).getByRole("heading", { name: step.question })).toBeFocused();
    await expect(main(page)).not.toContainText(text);
    await main(page).getByRole("radio", { name: step.options[0], exact: true }).check();
    await button(page, "Check").click();
    await expect(main(page)).toContainText(text);
    // A page out of sight is silent.
    await button(page, "Play again").click();
    expect(await isSpeaking(page)).toBe(true);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await isSpeaking(page)).toBe(false);
  });

  test("played before the device has listed its voices, a recording waits for them and its text stays hidden", async ({ page }) => {
    await useVoices(page, ["fr-FR"], { late: 1_200 });
    await learner(page, "/learn");
    const step = await openStep(page, "m01-l4", "l1");
    if (step.type !== "listen") throw new Error("Not a listening step");
    await button(page, "Play the recording").click();
    expect(await spoken(page)).toEqual([]);
    await expect(main(page).getByRole("heading", { name: step.question })).toBeVisible();
    expect((await spoken(page)).length).toBeGreaterThan(0);
    await expect(main(page)).not.toContainText(step.script[0].text.slice(0, 20));
  });

  test("the text of a recording shows before the answer only when the learner asks for it", async ({ page }) => {
    await useVoices(page, ["fr-FR"]);
    await learner(page, "/learn");
    const step = await openStep(page, "m01-l4", "l1");
    if (step.type !== "listen") throw new Error("Not a listening step");
    const text = step.script[0].text.slice(0, 20);
    // The sound fails: it says so, and the text stays hidden.
    await page.evaluate(() => {
      speechSynthesis.speak = (utterance) => void setTimeout(() => utterance.onerror!({ error: "synthesis-failed" } as SpeechSynthesisErrorEvent));
    });
    await button(page, "Play the recording").click();
    await status(page, "The sound didn’t play.");
    await expect(main(page)).not.toContainText(text);
    await expect(main(page)).toContainText("The exam has no text");
    await button(page, "I can’t listen right now: show the text").click();
    await expect(main(page)).toContainText(text);
    await expect(main(page).getByRole("radio")).toHaveCount(4);
  });

  test("without a French voice, listening and dictation show the text with a note", async ({ page }) => {
    await useVoices(page, ["en-US"]);
    await learner(page, "/learn");
    const listen = await openStep(page, "m01-l4", "l1");
    await expect(main(page)).toContainText("This device has no French voice, so here is the text to read instead.");
    if (listen.type === "listen") await expect(main(page)).toContainText(listen.script[0].text.slice(0, 20));
    await checkAccessibility(page, "listening without a voice");
    await giveAnswer(page, listen);
    await openStep(page, FREE, "d1");
    await expect(main(page)).toContainText("This device has no French voice. Read the sentence, then type it from memory.");
    expect(await spoken(page)).toEqual([]);
  });

  test("writing is saved as it is typed; tips, checklist and model answer come once it is done", async ({ page, browser }) => {
    await learner(page, "/learn");
    const step = await openStep(page, "m01-l3", "w1");
    if (step.type !== "write") throw new Error("Not a writing step");
    const box = page.getByRole("textbox", { name: "Your text" });
    const model = step.modelAnswer.split("\n\n")[1].slice(0, 25);
    await expect(main(page)).not.toContainText(model);
    await button(page, "I’m done writing").click();
    await expect(main(page).getByRole("alert").filter({ hasText: "There is no text yet." })).toBeVisible();
    await expect(box).toBeFocused();
    const kept = page.waitForResponse((response) => response.url().includes("/work") && response.ok());
    await box.fill("Bonjour Clara");
    await kept;
    await checkAccessibility(page, "writing");
    await page.reload();
    await expect(box).toHaveValue("Bonjour Clara");

    // Another device has it too. Both change it, and the learner chooses.
    const phone = await onSecondDevice(browser, page, "/learn/m01-l3");
    const phoneBox = phone.getByRole("textbox", { name: "Your text" });
    await expect(phoneBox).toHaveValue("Bonjour Clara");
    for (const text of ["Bonjour Clara, un", "Bonjour Clara, un deux"]) {
      const sent = phone.waitForResponse((response) => response.url().includes("/work") && response.request().method() === "PUT");
      await phoneBox.fill(text);
      await sent;
    }
    await box.fill("Bonjour Clara, ici");
    await expect(page.getByRole("heading", { name: "This text was also changed on another device" })).toBeVisible();
    await button(page, "Use the other text").click();
    await expect(box).toHaveValue("Bonjour Clara, un deux");
    await phone.context().close();

    await button(page, "I’m done writing").click();
    await expect(page.getByRole("heading", { name: "Your text" })).toBeFocused();
    await expect(page.getByRole("region", { name: "Tips, not a score" })).toContainText("4 words. The task asks for 60 to 120.");
    await expect(main(page).getByRole("checkbox")).toHaveCount(step.checklist.length);
    await expect(main(page)).toContainText(model);
    await checkAccessibility(page, "writing, done");
    await button(page, "Change my text").click();
    await expect(box).toBeFocused();
    await expect(main(page)).not.toContainText(model);
  });

  test("speaking shows the ideas first and the sample only afterwards, without a word on pauses", async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const context = new AudioContext();
        const [sound, output] = [context.createOscillator(), context.createMediaStreamDestination()];
        sound.connect(output);
        sound.start();
        return output.stream;
      };
    });
    await learner(page, "/learn");
    const step = await openStep(page, FREE, "s1");
    if (step.type !== "speak") throw new Error("Not a speaking step");
    const sample = step.modelAnswer.slice(0, 30);
    const requests: string[] = [];
    await expect(main(page)).toContainText(step.ideas[0]);
    await expect(main(page)).not.toContainText(sample);
    await checkAccessibility(page, "speaking");
    page.on("request", (request) => requests.push(request.postData() ?? ""));
    await button(page, "Record").click();
    await expect(page.getByText("Recording", { exact: true })).toBeVisible();
    await expect(main(page)).toContainText(step.ideas[0]);
    await page.waitForTimeout(1_500);
    await button(page, "Stop").click();
    await expect(button(page, "Play my recording")).toBeVisible();
    await expect(main(page)).toContainText(sample);
    await expect(button(page, "Skip this task for now")).toHaveCount(0);
    await expect(main(page)).not.toContainText("pause");
    await checkAccessibility(page, "speaking, recorded");
    await button(page, "Continue").click();
    await expect(stepTitle(page)).toHaveText("Lesson done");
    await saved(page);
    // Only the place in the lesson was sent.
    for (const body of requests.filter(Boolean)) expect(Object.keys(JSON.parse(body)).sort()).toEqual(["answers", "done", "run", "step", "today"]);
  });

  test("in speaking task 2 the examiner's words are replies, asked aloud one after the other while the learner is recorded", async ({ page }) => {
    await useVoices(page, ["fr-CA"]);
    await premiumLearner(page);
    const step = await openStep(page, "m06-l3", "s1");
    if (step.type !== "speak" || !step.questions) throw new Error("Not a task with an examiner");
    await expect(main(page)).toContainText(`the examiner replies ${step.questions.length} times`);
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("", "NotAllowedError"));
    });
    const prepare = button(page, "Start preparing");
    if (await prepare.isVisible()) await prepare.click();
    await button(page, "Record").click();
    await button(page, "Start answering").click();
    await expect(main(page)).toContainText(`Reply 1 of ${step.questions.length}`);
    await expect(main(page)).toContainText(step.questions[0].text.slice(0, 20));
    await expect(page.getByRole("timer")).toBeVisible();
    expect((await spoken(page)).join(" ")).toContain(step.questions[0].text.slice(0, 15));
    await checkAccessibility(page, "speaking with an examiner");
    await button(page, "Stop").click();
    await expect(main(page)).toContainText(`You stopped at reply 1 of ${step.questions.length}, so the others didn’t come.`);
    await expect(page.getByRole("group", { name: "Check your recording" }).getByRole("checkbox")).toHaveCount(step.checklist!.length);
  });

  test("in a lesson too, what the examiner says is in sight while its clock runs, with the ideas under it", async ({ page }) => {
    test.slow();
    await useMicrophone(page);
    await premiumLearner(page);
    for (const id of ["m18-l2", "m13-l2"]) {
      const step = lessonFile(id).steps.find((step) => step.type === "speak");
      if (step?.type !== "speak" || !step.questions) throw new Error("Not a task with an examiner");
      for (const [width, height] of [[375, 667], [390, 844], [320, 256], [640, 400], [1280, 800]]) {
        await page.setViewportSize({ width, height });
        await openStep(page, id, step.id);
        if (step.prepSeconds) await button(page, "Start preparing").click();
        await button(page, "Record").press("Enter");
        await expectExaminerInView(page, step.questions[0].text, `${id} at ${width} x ${height}`);
      }
      await checkAccessibility(page, "speaking with an examiner, with the ideas under the button");
      const top = (name: string) => main(page).getByText(name, { exact: true }).evaluate((element) => element.getBoundingClientRect().top);
      expect(await top("Ideas you can use")).toBeGreaterThan(await top("Stop"));
    }
  });

  test("the clock of a writing step leaves out the time spent on the feedback", async ({ page }) => {
    await page.clock.install();
    await learner(page, "/learn");
    await openStep(page, "m01-l3", "w1");
    await button(page, "Time myself on this step").click();
    await page.getByRole("textbox", { name: "Your text" }).fill("Bonjour Clara");
    await page.clock.runFor("02:00");
    await button(page, "I’m done writing").click();
    await expect(main(page)).toContainText(/You used 2 minutes/);
    await page.clock.runFor("05:00");
    await button(page, "Change my text").click();
    await expect(page.getByRole("timer")).toHaveText(/2:\d\d$/);
  });

  test("a reading step can be timed, and says the time that was used", async ({ page }) => {
    await premiumLearner(page);
    const { id, steps } = lessonFile("m03-l1");
    const step = await openStep(page, id, steps.find(({ type }) => type === "read")!.id);
    await button(page, "Time myself on this step").press("Enter");
    // The focus stays, whether the clock is started or stopped.
    await expect(button(page, "Stop timing")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(button(page, "Time myself on this step")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("timer")).toHaveText(/0:0\d$/);
    await giveAnswer(page, step);
    await expect(main(page)).toContainText(/You used \d+ seconds?\. In the exam/);
  });

  test("a skipped task is named at the end of the lesson and waits on Today", async ({ page }) => {
    await learner(page, "/learn");
    await openStep(page, FREE, "s1");
    await button(page, "Skip this task for now").click();
    await expect(page.getByRole("region", { name: "A task to finish" })).toBeVisible();
    await expect(main(page)).not.toContainText("Every answer was right");
    await saved(page);
    await page.goto("/today");
    await expect(page.getByRole("region", { name: "Tasks to finish" }).getByRole("link")).toHaveAttribute("href", `/learn/${FREE}`);
  });

  test("a text shorter than its task asks for is only started: the lesson, Today and the progress page say so", async ({ page }) => {
    await premiumLearner(page);
    await openStep(page, "m05-l1", "w1");
    await page.getByRole("textbox", { name: "Your text" }).fill("Bonjour, j'ai allé au parc.");
    await button(page, "I’m done writing").click();
    await expect(page.getByRole("region", { name: "Tips, not a score" })).toContainText("« je suis allé(e) ». Look again at « j'ai allé »");
    await expect(main(page)).toContainText(/Started, not done yet: the task asks for at least \d+ words/);
    await button(page, "Continue").click();
    await expect(page.getByRole("region", { name: "A task to finish" })).toBeVisible();
    await saved(page);
    await page.goto("/progress");
    await expect(main(page)).toContainText(/Writing tasks done: 0 of \d+/);
    await expect(main(page)).toContainText(/\d tasks? skipped or only started/);
    await expect(main(page)).toContainText(/Last 7 days: 1 lesson or checkpoint finished/);
    await expect(main(page)).toContainText("Before that: nothing finished");
    await expect(main(page).getByRole("region", { name: "The course" })).not.toContainText("%");
    await checkAccessibility(page, "the progress page");
  });

  test("a report that isn't sent yet waits while the learner looks at another step", async ({ page }) => {
    await learner(page, "/learn");
    await openStep(page, FREE, "s1");
    await page.getByText("Report a problem with this step").click();
    const note = page.getByRole("textbox", { name: /What is wrong/ });
    await note.fill("The third idea");
    await button(page, "Previous step").click();
    await expect(note).toBeHidden();
    await button(page, "Back to where I was").click();
    await expect(note).toHaveValue("The third idea");
  });

  test("on a very low screen the verdict is in sight after an answer, and no bar covers it", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 256 });
    await learner(page, "/learn");
    const step = await openStep(page, "m01-check", "q1");
    await giveAnswer(page, step, false);
    const { y } = (await result(page).getByRole("heading").boundingBox())!;
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThan(200);
    expect(await page.locator(".site-nav").evaluate((nav) => getComputedStyle(nav).position)).toBe("static");
  });

  test("with forced colours the chosen answer looks unlike the others", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await learner(page, "/learn");
    const { steps } = lessonFile(FREE);
    await openStep(page, FREE, steps.find(({ type }) => type === "choice")!.id);
    const fills = () => main(page).locator("label > span[aria-hidden]:first-of-type").evaluateAll((all) => all.map((one) => getComputedStyle(one).backgroundColor));
    expect(new Set(await fills()).size).toBe(1);
    await main(page).getByRole("radio").first().check();
    const [first, ...rest] = await fills();
    expect(rest).not.toContain(first);
  });

  test("time to prepare is counted down once the learner asks for it", async ({ page }) => {
    await premiumLearner(page);
    const step = await openStep(page, "m06-l2", "s1");
    if (step.type !== "speak") throw new Error("Not a speaking step");
    await expect(main(page)).toContainText("You have 60 seconds to prepare");
    await expect(page.getByRole("timer")).toHaveCount(0);
    await button(page, "Start preparing").click();
    await expect(page.getByRole("timer")).toHaveText(/0:5\d$/);
    await expect(main(page)).toContainText(step.ideas[0]);
  });
});

test("on a phone the button that leads on is in sight at every step, above the bar", async ({ page }) => {
  test.setTimeout(120_000);
  await useVoices(page, ["fr-CA"]);
  await premiumLearner(page);
  // As on a phone with a bar of its own at the bottom of the screen.
  await page.setViewportSize({ width: 390, height: 664 });
  await (await page.context().newCDPSession(page)).send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
  const bar = page.getByRole("navigation", { name: "Your pages" });
  const inSight = async (action: Locator, where: string) => {
    await expect(action, where).toBeInViewport({ ratio: 1 });
    await expect(async () => {
      const [box, below] = [(await action.boundingBox())!, (await bar.boundingBox())!];
      expect(box.y + box.height, where).toBeLessThanOrEqual(below.y);
      // Nothing lies over it.
      expect(await action.evaluate((element, [x, y]) => element.contains(document.elementFromPoint(x, y)), [box.x + box.width / 2, box.y + box.height / 2]), where).toBe(true);
    }).toPass({ timeout: 5_000 });
  };
  const steps = [
    ["m03-l1", "explain"], ["m03-l1", "choice"], [FREE, "gap"], [FREE, "order"], [FREE, "match"], [FREE, "dictation"], ["m09-l1", "listen"], ["m10-l1", "read"],
    ["m08-l3", "write"], ["m06-l2", "speak"],
  ] as const;
  const placeOf = ([lessonId, type]: readonly [string, string]) => lessonFile(lessonId).steps.findIndex((step) => step.type === type);
  // A lesson never goes back by itself, so its steps are opened in their order.
  for (const [lessonId, type] of steps.toSorted((a, b) => placeOf(a) - placeOf(b))) {
    const where = `${lessonId} ${type}`;
    const step = await openStep(page, lessonId, lessonFile(lessonId).steps[placeOf([lessonId, type])].id);
    if (step.type === "explain" || step.type === "tip") {
      await inSight(button(page, "Continue"), where);
      continue;
    }
    // Here the button comes after the task and would cover it, so it is reached by scrolling, and nothing lies over it then.
    if (step.type === "speak") {
      await button(page, "Start preparing").scrollIntoViewIfNeeded();
      await inSight(button(page, "Start preparing"), where);
      await button(page, "Start preparing").click();
      await button(page, "Record").or(button(page, "Start answering")).scrollIntoViewIfNeeded();
      await inSight(button(page, "Record").or(button(page, "Start answering")), where);
      continue;
    }
    if (step.type === "write") {
      await button(page, "I’m done writing").scrollIntoViewIfNeeded();
      await inSight(button(page, "I’m done writing"), where);
      await page.getByRole("textbox", { name: "Your text" }).fill(step.modelAnswer);
      await button(page, "I’m done writing").click();
      await inSight(button(page, "Continue"), `${where}, done`);
      continue;
    }
    if (step.type === "read") {
      // A text is read before it is answered, so its first screen may have no button: it is further down, not under the bar.
      const check = button(page, "Check");
      expect((await check.boundingBox())!.y, where).toBeGreaterThan(664);
      // It is in sight as soon as the answers are.
      await main(page).getByRole("radio").first().scrollIntoViewIfNeeded();
    }
    await inSight(button(page, step.type === "listen" ? "Play the recording" : "Check"), where);
    await giveAnswer(page, step, false);
    await inSight(button(page, "Continue"), `${where}, answered`);
  }
});

test("in a narrow window with a scrollbar, the button's bar is as wide as the page and no wider", async ({ playwright, baseURL }) => {
  // Playwright hides scrollbars, unless its browser is started without that.
  const browser = await playwright.chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 500, height: 700 } });
    await learner(page);
    await expect(button(page, "Continue")).toBeVisible();
    // One that takes its own room, on every system.
    await page.addStyleTag({ content: "html { overflow-y: scroll } ::-webkit-scrollbar { width: 16px }" });
    // The scrollbar may take its room only in the next frame.
    const widths = () => page.evaluate(() => {
      const { clientWidth, scrollWidth } = document.documentElement;
      return { page: clientWidth, content: scrollWidth, bar: document.querySelector(".step-main")!.getBoundingClientRect().width };
    });
    await expect.poll(widths).toEqual({ page: 484, content: 484, bar: 484 });
  } finally {
    await browser.close();
  }
});

test.describe("saving", () => {
  test("a lesson goes on at its step after a reload and on another device", async ({ page, browser }) => {
    await learner(page);
    const { steps } = lessonFile(FREE);
    for (const step of steps.slice(0, 3)) await passStep(page, step);
    await saved(page);
    await page.reload();
    await expect(place(page, 4, steps.length)).toBeVisible();
    await expect(stepTitle(page)).toHaveText("Listening and reading: who controls the clock?");
    const phone = await onSecondDevice(browser, page, `/learn/${FREE}`);
    await expect(place(phone, 4, steps.length)).toBeVisible();
    // The course page leads back into it.
    await phone.goto("/learn");
    await expect(main(phone)).toContainText("You are in the middle of");
    await phone.getByRole("link", { name: "Continue", exact: true }).click();
    await expect(place(phone, 4, steps.length)).toBeVisible();
    await phone.context().close();
  });

  test("answers given without a connection survive a reload and are sent when it returns", async ({ page, browser }) => {
    await learner(page);
    const { steps } = lessonFile(FREE);
    await page.route("**/api/course/**", (route) => route.abort());
    await passStep(page, steps[0]);
    await passStep(page, steps[1], false);
    await status(page, "No connection right now. Your answers are safe on this device");
    await expect(page.getByText("Not saved yet")).toBeVisible();
    await page.reload();
    await expect(place(page, 3, steps.length)).toBeVisible();
    await page.unroute("**/api/course/**");
    await page.evaluate(() => void dispatchEvent(new Event("online")));
    await saved(page);
    const phone = await onSecondDevice(browser, page, `/learn/${FREE}`);
    await expect(place(phone, 3, steps.length)).toBeVisible();
    await button(phone, "Previous step").click();
    await expect(main(phone)).toContainText("You have answered this one before.");
    await phone.context().close();
  });

  test("a text written offline and left behind is never called saved, and is sent from any page of the course", async ({ page }) => {
    const email = await learner(page, "/learn");
    await openStep(page, "m01-l3", "w1");
    await page.route("**/api/course/**", (route) => route.abort());
    await page.getByRole("textbox", { name: "Your text" }).fill("Bonjour Clara");
    await expect(page.getByText("Saving…").or(page.getByText("Not saved yet")).first()).toBeVisible();
    await expect(page.getByText("Saved", { exact: true })).toHaveCount(0);
    await button(page, "Previous step").click();
    await expect(page.getByText("Not saved yet")).toBeVisible();
    await status(page, "Work from an earlier lesson is safe on this device");
    await page.goto("/learn");
    await status(page, "Work from an earlier lesson is safe on this device");
    await checkAccessibility(page, "the course page with unsent work");
    expect(textOf(email, "m01-l3", "w1")).toBe("");
    // Back later, with a connection.
    await page.unroute("**/api/course/**");
    await page.goto("/learn");
    await expect.poll(() => textOf(email, "m01-l3", "w1")).toBe("Bonjour Clara");
    await expect(main(page).getByRole("status")).toBeEmpty();
  });

  test("answers left in one lesson are sent from another, and then the course page shows them", async ({ page }) => {
    const email = await learner(page);
    await page.route("**/api/course/m01-l1/**", (route) => route.abort());
    await passStep(page, lessonFile(FREE).steps[0]);
    await passStep(page, lessonFile(FREE).steps[1]);
    await expect(page.getByText("Not saved yet")).toBeVisible();
    await page.goto("/learn/m01-l2");
    await expect(page.getByText("Not saved yet")).toBeVisible();
    expect(answersOf(email, FREE)).toEqual({});
    await page.unroute("**/api/course/m01-l1/**");
    // This page may send them at the very moment that the next one is made.
    await page.goto("/learn");
    await expect.poll(() => answersOf(email, FREE)).toEqual({ m1: { right: true, tries: 1 } });
    await expect(main(page)).toContainText("You are in the middle of");
  });

  for (const [path, link, fresh] of [["/learn", "Course", `1 of ${COUNT} done`], ["/today", "Today", "Done today"]]) {
    test(`a save that ends on the way to ${path} still shows there`, async ({ page }) => {
      await learner(page);
      const last = lessonFile(FREE).steps.at(-1)!;
      await openStep(page, FREE, last.id);
      await saved(page);
      // The lesson's end is on its way to the server, slowly.
      let letGo = () => {};
      const held = new Promise<void>((resolve) => (letGo = resolve));
      await page.route(`**/api/course/${FREE}/progress`, async (route) => {
        await held;
        await route.continue();
      });
      // The page is made before the save arrives, and gets to the learner after it.
      let made = 0;
      await page.route((url) => url.pathname === path, async (route) => {
        const response = await route.fetch();
        if (made++ === 0) {
          letGo();
          await expect.poll(() => page.evaluate((id) => Object.keys(localStorage).filter((key) => key.endsWith(`:lesson:${id}`)).map((key) => JSON.parse(localStorage[key]).unsaved), FREE)).toEqual([false]);
        }
        await route.fulfill({ response });
      });
      await passStep(page, last);
      await expect(page.getByText("right first time")).toBeVisible();
      await page.getByRole("navigation", { name: "Your pages" }).getByRole("link", { name: link }).click();
      await expect(page).toHaveURL(path);
      await expect(main(page)).toContainText(fresh);
      expect(made).toBe(2);
    });
  }

  test("a text that was changed on two devices leads from the course page to the choice", async ({ page, browser }) => {
    const email = await learner(page, "/learn");
    await openStep(page, "m01-l3", "w1");
    await page.route("**/api/course/**", (route) => route.abort());
    await page.getByRole("textbox", { name: "Your text" }).fill("From the laptop");
    await button(page, "Previous step").click();
    const phone = await onSecondDevice(browser, page, "/learn/m01-l3");
    await phone.getByRole("textbox", { name: "Your text" }).fill("From the phone");
    await expect.poll(() => textOf(email, "m01-l3", "w1")).toBe("From the phone");
    await phone.context().close();
    await page.unroute("**/api/course/**");
    await page.goto("/learn");
    await page.getByRole("link", { name: "Choose which text to keep" }).click();
    await button(page, "Keep the text on this screen").click();
    await expect.poll(() => textOf(email, "m01-l3", "w1")).toBe("From the laptop");
    await saved(page);
  });

  test("the choice between two texts can be reached after the lesson was started again", async ({ page, browser }) => {
    const email = await learner(page, "/learn");
    await openStep(page, "m01-l3", "w1");
    await page.route("**/api/course/**", (route) => route.abort());
    await page.getByRole("textbox", { name: "Your text" }).fill("From the laptop");
    await button(page, "Previous step").click();
    const phone = await onSecondDevice(browser, page, "/learn/m01-l3");
    await phone.getByRole("textbox", { name: "Your text" }).fill("From the phone");
    await expect.poll(() => textOf(email, "m01-l3", "w1")).toBe("From the phone");
    expect((await phone.request.post("/api/course/m01-l3/progress", { data: { run: 1 } })).ok()).toBe(true);
    await phone.context().close();
    await page.unroute("**/api/course/**");
    await page.goto("/learn/m01-l3");
    await expect(place(page, 1, lessonFile("m01-l3").steps.length)).toBeVisible();
    await page.getByRole("link", { name: "Choose which text to keep" }).click();
    await button(page, "Keep the text on this screen").click();
    await expect.poll(() => textOf(email, "m01-l3", "w1")).toBe("From the laptop");
    // This run hasn't come this far, so nothing here leads to the steps between: only back.
    await expect(button(page, "Back to where I was")).toBeVisible();
    for (const name of ["Previous step", "Skip this task for now"]) await expect(button(page, name)).toHaveCount(0);
    await button(page, "I’m done writing").click();
    await expect(button(page, "Continue")).toHaveCount(0);
    await button(page, "Go back to step 1").click();
    await expect(place(page, 1, lessonFile("m01-l3").steps.length)).toBeVisible();
  });

  test("a text in a lesson that is locked by now can be kept as a file, then taken off this device", async ({ page }) => {
    const email = await premiumLearner(page);
    const lessonId = "m05-l1";
    await openStep(page, lessonId, lessonFile(lessonId).steps.find(({ type }) => type === "write")!.id);
    await page.route("**/api/course/**", (route) => route.abort());
    await page.getByRole("textbox", { name: "Your text" }).fill("Bonjour Clara");
    await button(page, "Previous step").click();
    endPremium(email);
    await page.unroute("**/api/course/**");
    await page.goto(`/learn/${FREE}`);
    await status(page, "Some work from an earlier lesson can’t be saved");
    // It says nothing about the work in this lesson.
    await expect(page.getByText("Not saved yet")).toHaveCount(0);
    await button(page, "Continue").click();
    await saved(page);

    await button(page, "See it, or remove it from this device").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Module 5, lesson 1");
    await expect(dialog).toContainText("Bonjour Clara");
    await checkAccessibility(page, "work that can't be saved");
    const waiting = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download a copy" }).click();
    expect(readFileSync(await (await waiting).path(), "utf8")).toBe("Module 5, lesson 1\n\nBonjour Clara\n");
    await dialog.getByRole("button", { name: "Leave it here" }).click();
    await status(page, "Some work from an earlier lesson can’t be saved");
    // Changed in another tab while the list is open: what the learner hasn't seen stays, and is shown the next time.
    await button(page, "See it, or remove it from this device").click();
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((key) => key.includes(":work:m05-l1:"))!;
      const stored = JSON.parse(localStorage[key]);
      localStorage[key] = JSON.stringify({ ...stored, text: "Bonjour Clara et Paul", rev: stored.rev + 1 });
    });
    await dialog.getByRole("button", { name: "Remove it for good" }).click();
    await status(page, "Some work was added or changed while you were looking at the list");
    await button(page, "See it, or remove it from this device").click();
    await expect(dialog).toContainText("Bonjour Clara et Paul");
    await dialog.getByRole("button", { name: "Remove it for good" }).click();
    await expect(page.getByText("Removed from this device.")).toBeFocused();
    await page.goto("/learn");
    await expect(main(page)).toContainText(`0 of ${COUNT} done`);
    await expect(main(page)).not.toContainText("can’t be saved");
  });

  test("a problem report is stored with its step and note", async ({ page }) => {
    const email = await learner(page);
    await button(page, "Continue").click();
    await main(page).getByText("Report a problem with this step").click();
    await page.getByLabel("What is wrong?").fill("Two right answers");
    await button(page, "Send the report").click();
    const thanks = page.getByText("Thank you. Your report is saved");
    await expect(thanks).toBeFocused();
    expect(reportsOf(email)).toEqual([`${FREE} m1: Two right answers`]);
    // Once for each step until staff have looked at it.
    await page.reload();
    await main(page).getByText("Report a problem with this step").click();
    await button(page, "Send the report").click();
    await expect(page.getByText("You have already reported this step")).toBeFocused();
    expect(reportsOf(email)).toHaveLength(1);
    // Signed out in another tab.
    await button(page, "Previous step").click();
    await main(page).getByText("Report a problem with this step").click();
    await page.getByLabel("What is wrong?").fill("A typo");
    await page.context().clearCookies();
    await button(page, "Send the report").click();
    await status(page, "You are signed out, so we couldn’t send your report.");
    await expect(page.getByLabel("What is wrong?")).toHaveValue("A typo");
    await expect(main(page).getByRole("link", { name: "Sign in again" })).toBeVisible();
  });
});

test("a checkpoint fails, names the lessons to revisit, and passes on a new run", async ({ page }) => {
  test.setTimeout(120_000);
  await learner(page, "/learn/m01-check");
  const titles = outline.modules[0].lessons.map(({ title }) => title);
  // Three wrong about lesson 1 and one about lesson 3.
  await finishLesson(page, "m01-check", [0, 1, 2, 6]);
  await expect(stepTitle(page)).toHaveText("Not passed yet");
  await expect(main(page)).toContainText("8 of 12 right first time");
  await expect(main(page)).toContainText("You need 9 to pass.");
  const revisit = page.getByRole("region", { name: "Lessons to revisit" }).getByRole("link");
  await expect(revisit).toHaveText([new RegExp(`${titles[0]}\\s*3 questions missed`), new RegExp(`${titles[2]}\\s*1 question missed`)]);
  await saved(page);
  await checkAccessibility(page, "a checkpoint that wasn't passed");
  await page.goto("/learn");
  const row = page.getByRole("link", { name: "Checkpoint: 12 questions on this module" }).first();
  await expect(row).toContainText("Not passed yet: 8 of 12, and 9 pass");

  await row.click();
  await expect(stepTitle(page)).toHaveText("Not passed yet");
  await button(page, "Take it again").click();
  await expect(stepTitle(page)).toBeFocused();
  // Eight right before don't add up with these.
  await finishLesson(page, "m01-check", [3]);
  await expect(stepTitle(page)).toHaveText("Checkpoint passed");
  await expect(main(page)).toContainText("11 of 12 right first time");
  await expect(page.getByRole("link", { name: "See what premium adds" })).toHaveAttribute("href", "/learn/m02-l1");
  await saved(page);
  await page.goto("/learn");
  await expect(row).toContainText("Passed: 11 of 12 right first time");
});

test("the first steps work with the keyboard alone", async ({ page }) => {
  await useVoices(page, ["fr-CA"]);
  await learner(page);
  const press = async (name: string) => {
    // Nothing takes the focus until the page has come to life.
    await expect(async () => {
      await button(page, name).focus();
      await expect(button(page, name)).toBeFocused({ timeout: 100 });
    }).toPass();
    await page.keyboard.press("Enter");
  };
  await press("Continue");
  await expect(stepTitle(page)).toBeFocused();
  // Match: Tab goes into the open item, Enter gives the answer, and the focus moves on.
  const match = lessonFile(FREE).steps[1];
  if (match.type !== "match") throw new Error("Not a match step");
  await page.keyboard.press("Tab");
  for (const { right } of match.pairs) {
    await expect(page.locator("[aria-expanded=true]")).toBeFocused();
    for (;;) {
      await page.keyboard.press("Tab");
      const name = await page.evaluate(() => document.activeElement!.textContent!.replaceAll("\u00a0", " "));
      if (name === right) break;
    }
    await page.keyboard.press("Enter");
  }
  await expect(button(page, "Check")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(result(page).getByRole("heading")).toHaveText("Right");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  // Choice: arrows choose, Enter checks.
  await expect(stepTitle(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(result(page)).toBeFocused();
});

for (const width of [390, 1280]) {
  test(`the course page and an explanation are accessible at ${width} px and never scroll sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await useVoices(page, ["fr-CA"]);
    await learner(page, "/learn");
    for (const { title } of outline.modules.slice(1)) await main(page).getByRole("heading", { name: title }).click();
    await checkAccessibility(page, "the course page");
    await page.goto(`/learn/${FREE}`);
    await expect(page.getByRole("button", { name: /^Listen:/ })).toHaveCount(4);
    await checkAccessibility(page, "an explanation");
  });
}

test("with the widest text spacing nothing is cut off or scrolls sideways on a phone", async ({ page }) => {
  setStaff(await learner(page, "/learn"));
  for (const path of ["/learn", `/learn/${FREE}`, "/pricing", "/account", "/admin/content", `/admin/content/${FREE}`]) {
    await page.goto(path);
    // The style sheet that a reader may bring along, by WCAG 1.4.12.
    await page.evaluate(() => {
      for (const element of document.querySelectorAll<HTMLElement>("body *")) {
        element.style.letterSpacing = "0.12em";
        element.style.wordSpacing = "0.16em";
        element.style.lineHeight = "1.5";
      }
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
});
