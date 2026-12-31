import { expect, type Page } from "@playwright/test";
import type { AttemptResult } from "@/lib/attempts/types";
import type { Part, SpeakingInput } from "@/lib/checks/types";
import content from "../../content/tcf-canada.json" with { type: "json" };
import { probe } from "./bodies";
import { finishByApi } from "./listening";
import { newEmail, signIn } from "./sign-in";

/** The opinion question of the speaking part, with its ideas for and against. */
export const opinion = content.speaking.opinions.find(({ id }) => id === "t1")!;
/** What nobody may see before the speaking part is finished, in a form to search for. */
export const ideas = [opinion.for, opinion.against].map(probe);

/** Signs in a new learner and begins an initial test, up to the page where listening can be started. */
export async function startCheck(page: Page, email = newEmail()): Promise<void> {
  await signIn(page, email, "/start");
  await page.getByRole("button", { name: "Start with listening" }).click();
  await expect(page).toHaveURL("/start/listening");
  await expect(page.getByRole("button", { name: "Start listening" })).toBeEnabled();
}

/** The attempt that the test gave to its current part, out of that part's page. */
export async function attemptIdOf(page: Page, part: "listening" | "reading"): Promise<string> {
  const html = await (await page.request.get(`/start/${part}`)).text();
  const id = /attemptId\\?":\\?"([0-9a-f-]{36})/.exec(html)?.[1];
  if (!id) throw new Error(`The page of ${part} names no attempt: is it the current part?`);
  return id;
}

/** Takes the current part through the API, with the first `right` of its 6 questions right and the others wrong. */
export async function finishLevelByApi(page: Page, paper: "L" | "R", right: number): Promise<AttemptResult> {
  const id = await attemptIdOf(page, paper === "L" ? "listening" : "reading");
  const outcomes = Array.from({ length: 6 }, (_, i) => (i < right ? "right" : "wrong"));
  return (await finishByApi(page, outcomes, { id, paper, setKind: "level" })).result;
}

/** The test whose writing or speaking part is open now, out of that part's page. */
async function checkIdOf(page: Page, part: "writing" | "speaking"): Promise<string> {
  const html = await (await page.request.get(`/start/${part}`)).text();
  const id = /checkId\\?":\\?"([0-9a-f-]{36})/.exec(html)?.[1];
  if (!id) throw new Error(`The page of ${part} names no test: is it the current part?`);
  return id;
}

async function finishByCheckApi(page: Page, part: "writing" | "speaking", data: object): Promise<void> {
  const response = await page.request.post(`/api/checks/${await checkIdOf(page, part)}/${part}`, { data });
  if (!response.ok()) throw new Error(`Could not finish ${part}: ${response.status()}`);
}

/** Opens a part of a test just begun, after finishing the ones before it through the API: 3 right each, and a short text. */
export async function goToPart(page: Page, part: Part): Promise<void> {
  if (part !== "listening") await finishLevelByApi(page, "L", 3);
  if (part === "writing" || part === "speaking") await finishLevelByApi(page, "R", 3);
  if (part === "speaking") await finishByCheckApi(page, "writing", { body: "Salut Nora" });
  await page.goto(`/start/${part}`);
}

/** Finishes a test just begun through the API, with this many of 6 right in listening and reading. Gives their attempts. */
export async function finishCheck(
  page: Page,
  right: { listening: number; reading: number },
  speaking: SpeakingInput = { skipped: true },
  body = "Salut Nora",
): Promise<{ listening: AttemptResult; reading: AttemptResult }> {
  const listening = await finishLevelByApi(page, "L", right.listening);
  const reading = await finishLevelByApi(page, "R", right.reading);
  await finishByCheckApi(page, "writing", { body });
  await finishByCheckApi(page, "speaking", speaking);
  return { listening, reading };
}
