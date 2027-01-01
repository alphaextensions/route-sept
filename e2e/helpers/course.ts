import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import type { LessonFile, Step } from "@/content/course/steps";
import { givePremium } from "./database";
import { newEmail, signIn } from "./sign-in";

/** A lesson as its file has it, with its answers. */
export const lessonFile = (id: string): LessonFile =>
  JSON.parse(readFileSync(new URL(`../../content/course/lessons/${id}.json`, import.meta.url), "utf8"));

export const stepTitle = (page: Page) => page.getByRole("main").locator("h2").first();
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** What the learner hears back. In a lesson its name is its heading; in the review it is "Result". */
export const result = (page: Page) => page.getByRole("group", { name: /^(Right|Not yet|Result)$/ });
export const place = (page: Page, number: number, total: number) => page.getByText(`Step ${number} of ${total}`, { exact: true });

/** Signs in a new learner with premium. Returns the email. */
export async function premiumLearner(page: Page, path = "/learn"): Promise<string> {
  const email = newEmail();
  await signIn(page, email, "/learn");
  givePremium(email);
  await page.goto(path);
  return email;
}

/**
 * Gives the page a device that reads aloud, in place of the browser's own: the test browser has no voices. What it reads
 * is in `spoken(page)`. `voices` are their languages. `slow`: a sentence never ends by itself. `late`: the device lists its
 * voices only after this many milliseconds. Call before the page is opened.
 */
export async function useVoices(page: Page, voices: string[], { slow = false, late = 0 } = {}): Promise<void> {
  await page.addInitScript(
    ({ voices, slow, late }) => {
      type Utterance = { text: string; onstart?: () => void; onend?: () => void; onerror?: (event: { error: string }) => void };
      const spoken: string[] = [];
      let listed = !late;
      setTimeout(() => {
        listed = true;
        device.dispatchEvent(new Event("voiceschanged"));
      }, late);
      let queue: Utterance[] = [];
      const device = Object.assign(new EventTarget(), {
        spoken,
        getVoices: () => (listed ? voices : []).map((lang) => ({ lang, name: lang })),
        speak(utterance: Utterance) {
          queue.push(utterance);
          if (queue.length === 1) begin();
        },
        cancel() {
          const dropped = queue;
          queue = [];
          setTimeout(() => dropped.forEach((utterance) => utterance.onerror?.({ error: "interrupted" })));
        },
        resume() {},
        busy: () => queue.length > 0,
        end() {
          queue.shift()?.onend?.();
          if (queue.length) begin();
        },
      });
      function begin() {
        const [utterance] = queue;
        spoken.push(utterance.text);
        setTimeout(() => {
          utterance.onstart?.();
          if (!slow && queue[0] === utterance) device.end();
        });
      }
      Object.defineProperty(window, "speechSynthesis", { value: device });
      Object.defineProperty(window, "SpeechSynthesisUtterance", {
        value: class {
          constructor(readonly text: string) {}
        },
      });
    },
    { voices, slow, late },
  );
}
type Device = { spoken: string[]; busy: () => boolean };
const device = <T>(page: Page, read: (device: Device) => T) =>
  page.evaluate(`(${read.toString()})(window.speechSynthesis)`) as Promise<T>;
export const spoken = (page: Page) => device(page, ({ spoken }) => spoken);
export const isSpeaking = (page: Page) => device(page, (synth) => synth.busy());

/** Tells the server that the learner got as far as this step, then opens the lesson there. */
export async function openStep(page: Page, lessonId: string, stepId: string): Promise<Step> {
  const { steps } = lessonFile(lessonId);
  const step = steps.findIndex(({ id }) => id === stepId);
  const data = { run: 1, step, answers: {}, done: false, today: new Date().toISOString().slice(0, 10) };
  const response = await page.request.put(`/api/course/${lessonId}/progress`, { data });
  if (!response.ok()) throw new Error(`Could not go to the step: ${response.status()}`);
  await page.goto(`/learn/${lessonId}`);
  await expect(place(page, step + 1, steps.length)).toBeVisible();
  return steps[step];
}

/** Answers the step on the screen. A wrong answer is always possible, whatever the step. */
export async function giveAnswer(page: Page, step: Step, right = true): Promise<void> {
  const main = page.getByRole("main");
  switch (step.type) {
    case "listen":
    case "read":
    case "choice":
      if (step.type === "listen") {
        // On a device with a voice the question comes after the recording.
        const play = button(page, "Play the recording");
        await expect(play.or(page.getByText("This device has no French voice"))).toBeVisible();
        if (await play.isVisible()) await play.click();
      }
      await main.getByRole("radio", { name: step.options[right ? 0 : 1], exact: true }).check();
      break;
    case "gap":
      await main.getByRole("textbox", { name: "Missing word or words" }).fill(right ? step.answers[0] : "xyz");
      break;
    case "order": {
      const bank = main.getByRole("group", { name: "Words to place" });
      const words = right ? step.words : [...step.words].reverse();
      for (const word of words) await bank.getByRole("button", { name: word, exact: true, pressed: false }).first().click();
      break;
    }
    case "match": {
      const rights = step.pairs.map((pair) => pair.right);
      const given = right ? rights : [...rights.slice(1), rights[0]];
      for (const text of given) {
        const open = main.locator("li").filter({ has: page.locator("[aria-expanded=true]") });
        await open.getByRole("listitem").getByRole("button", { name: text, exact: true }).first().click();
      }
      break;
    }
    case "dictation":
      await main.getByRole("textbox", { name: "What you hear" }).fill(right ? step.text : "Bonjour");
      break;
    default:
      throw new Error(`${step.type} has no answer`);
  }
  await button(page, "Check").click();
  await expect(result(page).getByRole("heading")).toHaveText(right ? "Right" : "Not yet");
}

const marked = new Set<Step["type"]>(["choice", "gap", "order", "match", "dictation", "listen", "read"]);

/** Passes the step on the screen, as a learner would. */
export async function passStep(page: Page, step: Step, right = true): Promise<void> {
  if (marked.has(step.type)) await giveAnswer(page, step, right);
  if (step.type === "write") {
    await page.getByRole("textbox", { name: "Your text" }).fill(step.modelAnswer);
    await button(page, "I’m done writing").click();
  }
  if (step.type === "speak") await button(page, "Skip this task for now").click();
  else await button(page, "Continue").click();
}

/** Takes a lesson that is open at its first step to its end. `wrong`: the marked steps to get wrong, by their order. */
export async function finishLesson(page: Page, lessonId: string, wrong: number[] = []): Promise<void> {
  const { steps } = lessonFile(lessonId);
  let count = 0;
  for (const [i, step] of steps.entries()) {
    await expect(place(page, i + 1, steps.length)).toBeVisible();
    await passStep(page, step, !(marked.has(step.type) && wrong.includes(count++)));
  }
  await expect(page.getByText(/^\d+ of \d+ right first time$/)).toBeVisible();
}

/** Gives the page a microphone that hears a steady tone. Call before the page is opened. */
export async function useMicrophone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const [sound, output] = [context.createOscillator(), context.createMediaStreamDestination()];
      sound.connect(output);
      sound.start();
      return output.stream;
    };
  });
}

/** Every line of what the examiner says is in the window, and nothing lies over it. */
export async function expectExaminerInView(page: Page, text: string, where: string): Promise<void> {
  const line = page.locator("[data-examiner] p[lang=fr]").first();
  await expect(line, where).toHaveText(text.replace(/ (?=[?!:;»])/g, "\u00a0"));
  await expect.poll(() => line.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return [...range.getClientRects()].filter(({ left, right, top, bottom }) => {
      const seen = (y: number) => element.contains(document.elementFromPoint((left + right) / 2, y));
      return top < 0 || bottom > innerHeight || !seen(top + 2) || !seen(bottom - 2);
    }).length;
  }), { message: `lines out of sight, ${where}` }).toBe(0);
}
