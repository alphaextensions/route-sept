import { expect, test, type Page } from "@playwright/test";
import outline from "../content/course/course.json" with { type: "json" };
import { checkAccessibility } from "./helpers/accessibility";
import { collectBodies, probe } from "./helpers/bodies";
import {
  button, finishLesson, giveAnswer, isSpeaking, lessonFile, openStep, passStep, place, premiumLearner, result, spoken, stepTitle, useVoices,
} from "./helpers/course";
import { cardsOf, endPremium, givePremium, reportsOf } from "./helpers/database";
import { newEmail, signIn } from "./helpers/sign-in";

const FREE = "m01-l1";
const PREMIUM = "m02-l1";
const main = (page: Page) => page.getByRole("main");
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();
const status = (page: Page, text: string) => expect(main(page).getByRole("status").filter({ hasText: text })).toBeVisible();

async function learner(page: Page, path = `/learn/${FREE}`) {
  const email = newEmail();
  await signIn(page, email, path);
  return email;
}

test.use({ viewport: { width: 390, height: 844 } });

test.describe("the course page", () => {
  test("lists the 12 modules with their lessons and one way on", async ({ page }) => {
    await learner(page, "/learn");
    await expect(main(page).getByRole("heading", { level: 2 })).toHaveCount(12);
    await expect(main(page)).toContainText("0 of 60 done");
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
  await expect(main(page)).toContainText("1 of 60 done");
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
    expect(statuses.slice(0, 3)).toEqual([404, 404, 404]);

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
      const why = "why" in step && step.why;
      if (why) await expect(result(page)).toContainText(why.replaceAll(/\s+/g, " ").split("«")[0].trim());
      await checkAccessibility(page, `${step.type}, answered wrong`);
      await button(page, "Try again").click();
      await expect(result(page)).toHaveCount(0);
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

  test("missing accents are right, with the spelling shown", async ({ page }) => {
    await useVoices(page, ["fr-CA"]);
    await learner(page, "/learn");
    await openStep(page, FREE, "d1");
    await page.getByRole("textbox", { name: "What you hear" }).fill("Pendant l'ecoute je ne peux pas revenir en arriere");
    await page.keyboard.press("Enter");
    await expect(result(page).getByRole("heading")).toHaveText("Right, but check the spelling");
    await expect(result(page)).toContainText("Pendant l'écoute, je ne peux pas revenir en arrière.");
    await expect(result(page)).toContainText("l'écoute (check the accents)");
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
    await useVoices(page, ["en-US", "fr-FR", "fr-CA"], true);
    await learner(page, "/learn");
    const step = await openStep(page, "m01-l4", "l1");
    if (step.type !== "listen") throw new Error("Not a listening step");
    const text = step.script[0].text.slice(0, 20);
    await button(page, "Play the recording").click();
    expect(await isSpeaking(page)).toBe(true);
    await expect(main(page).getByRole("radio")).toHaveCount(0);
    await expect(main(page)).not.toContainText(text);
    // Only French is read, and leaving the step ends it.
    expect(step.script[0].text).toContain((await spoken(page))[0]);
    await button(page, "Previous step").click();
    expect(await isSpeaking(page)).toBe(false);

    await button(page, "Back to where I was").click();
    await button(page, "Play the recording").click();
    // Pressed again, it stops.
    await button(page, "Play the recording").click();
    await expect(main(page).getByRole("radio")).toHaveCount(4);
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
    const email = await learner(page, "/learn");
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
    const phone = await (await browser.newContext()).newPage();
    await signIn(phone, email, "/learn/m01-l3");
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

test.describe("saving", () => {
  test("a lesson goes on at its step after a reload and on another device", async ({ page, browser }) => {
    const email = await learner(page);
    const { steps } = lessonFile(FREE);
    for (const step of steps.slice(0, 3)) await passStep(page, step);
    await saved(page);
    await page.reload();
    await expect(place(page, 4, steps.length)).toBeVisible();
    await expect(stepTitle(page)).toHaveText("Listening and reading: who controls the clock?");
    const phone = await (await browser.newContext()).newPage();
    await signIn(phone, email, `/learn/${FREE}`);
    await expect(place(phone, 4, steps.length)).toBeVisible();
    // The course page leads back into it.
    await phone.goto("/learn");
    await expect(main(phone)).toContainText("You are in the middle of");
    await phone.getByRole("link", { name: "Continue", exact: true }).click();
    await expect(place(phone, 4, steps.length)).toBeVisible();
    await phone.context().close();
  });

  test("answers given without a connection survive a reload and are sent when it returns", async ({ page, browser }) => {
    const email = await learner(page);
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
    const phone = await (await browser.newContext()).newPage();
    await signIn(phone, email, `/learn/${FREE}`);
    await expect(place(phone, 3, steps.length)).toBeVisible();
    await button(phone, "Previous step").click();
    await expect(main(phone)).toContainText("You have answered this one before.");
    await phone.context().close();
  });

  test("a problem report is stored with its step and note", async ({ page }) => {
    const email = await learner(page);
    await button(page, "Continue").click();
    await main(page).getByText("Report a problem with this step").click();
    await page.getByLabel("What is wrong?").fill("Two right answers");
    await button(page, "Send the report").click();
    await status(page, "Thank you. Your report is saved");
    expect(reportsOf(email)).toEqual([`${FREE} m1: Two right answers`]);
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
