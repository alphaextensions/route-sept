import { expect, type Page } from "@playwright/test";
import type { AttemptResult } from "@/lib/attempts/types";
import type { Part } from "@/lib/checks/types";
import { finishByApi } from "./listening";
import { newEmail, signIn } from "./sign-in";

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

/** Opens a part of a test just begun, after finishing the ones before it through the API with 3 right each. */
export async function goToPart(page: Page, part: Exclude<Part, "speaking">): Promise<void> {
  if (part !== "listening") await finishLevelByApi(page, "L", 3);
  if (part === "writing") await finishLevelByApi(page, "R", 3);
  await page.goto(`/start/${part}`);
}
