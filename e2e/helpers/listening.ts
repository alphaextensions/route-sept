import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import type { AttemptResult, AttemptView } from "@/lib/attempts/types";
import content from "../../content/tcf-canada.json" with { type: "json" };
import { newEmail, signIn } from "./sign-in";

/** Plays every recording 16 times faster, and without sound. Call before the page is opened. */
export async function speedUpRecordings(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.muted = true;
      this.defaultPlaybackRate = this.playbackRate = 16;
      return play.call(this);
    };
  });
}

export const heading = (page: Page, number: number, total = 12) =>
  page.getByRole("heading", { name: `Question ${number} of ${total}` });
export const playButton = (page: Page) => page.getByRole("button", { name: "Play the recording" });
export const options = (page: Page) => page.getByRole("radio");

/** Signs in a new learner and starts a test. */
export async function startTest(page: Page): Promise<void> {
  await signIn(page, newEmail(), "/practice/listening");
  await page.getByRole("button", { name: "Start the test" }).click();
  await expect(heading(page, 1)).toBeVisible();
}

/** Tells the server that the learner got as far as this question, then loads the page again. */
export async function skipTo(page: Page, number: number): Promise<void> {
  await page.evaluate(async (currentIndex) => {
    const key = Object.keys(localStorage).find((name) => /^route-sept:[^:]+:attempt$/.test(name))!;
    const response = await fetch(`/api/attempts/${localStorage.getItem(key)}/answers`, {
      method: "PUT",
      body: JSON.stringify({ answers: [], currentIndex }),
    });
    if (response.status !== 204) throw new Error(`Could not skip: ${response.status}`);
  }, number - 1);
  await page.reload();
  await expect(heading(page, number)).toBeVisible();
}

/** Plays the recording and waits for the question. */
export async function hear(page: Page): Promise<void> {
  await playButton(page).click();
  await expect(options(page)).toHaveCount(4);
}

export type Outcome = "right" | "wrong" | "blank";

/** The displayed position to choose for this outcome, or null to leave the question blank. */
export function positionFor({ id, options }: AttemptView["questions"][number], outcome: Outcome): number | null {
  if (outcome === "blank") return null;
  const item = [...content.listening, ...content.reading].find((candidate) => candidate.id === id)!;
  const right = options.indexOf(item.options[item.answer]);
  return outcome === "right" ? right : (right + 1) % 4;
}

/**
 * Takes a whole test through the API, for the learner signed in on this page: a short listening test, unless
 * `test` says otherwise. `shown`: the questions as dealt.
 */
export async function finishByApi(
  page: Page,
  outcomes: Outcome[],
  test: Pick<AttemptView, "id" | "paper" | "setKind"> = { id: randomUUID(), paper: "L", setKind: "short" },
): Promise<{ result: AttemptResult; shown: AttemptView["questions"] }> {
  const call = async (path: string, body: object) => {
    const response = await page.request.post(`/api/attempts${path}`, { data: body });
    if (!response.ok()) throw new Error(`Could not take the test: ${response.status()}`);
    return response.json();
  };
  const attempt: AttemptView = await call("", test);
  const answers = attempt.questions.flatMap((question, i) => {
    const position = positionFor(question, outcomes[i]);
    return position === null ? [] : { itemId: question.id, position, answeredAt: attempt.serverNow, rev: 1 };
  });
  return { result: await call(`/${attempt.id}/finish`, { answers }), shown: attempt.questions };
}
