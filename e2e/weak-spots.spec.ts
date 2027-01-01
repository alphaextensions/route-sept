import { expect, test, type Page } from "@playwright/test";
import course from "../content/course/course.json" with { type: "json" };
import { checkAccessibility } from "./helpers/accessibility";
import { button, lessonFile, premiumLearner, spoken, useVoices } from "./helpers/course";
import { newEmail, signIn } from "./helpers/sign-in";

const [mock] = course.mocks;
const main = (page: Page) => page.getByRole("main");
const LIST = "/practice/weak-spots";

function questions(skill: "listening" | "reading") {
  return lessonFile(`${mock.id}-${skill}`).steps.map((step) => {
    if (step.type !== "listen" && step.type !== "read") throw new Error("Not a question");
    return step;
  });
}
/** Ends a paper as its page would: everything right but these questions, by their number. */
async function finishPaper(page: Page, skill: "listening" | "reading", wrong: number[]) {
  const answers = Object.fromEntries(questions(skill).map(({ id }, i) => [id, { right: !wrong.includes(i + 1), tries: 1 }]));
  const data = { run: 1, step: 39, answers, done: true, today: new Date().toISOString().slice(0, 10) };
  const response = await page.request.put(`/api/course/${mock.id}-${skill}/progress`, { data });
  expect(response.ok()).toBe(true);
}

test.use({ viewport: { width: 390, height: 844 } });

test("without premium the drills are locked, and their address gives no answers", async ({ page }) => {
  await signIn(page, newEmail(), LIST);
  for (const path of [LIST, `${LIST}/reading-third-1`]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: "See what premium adds" })).toBeVisible();
  }
  const response = await page.request.put("/api/weak-spots", { data: { paper: `${mock.id}-reading`, step: "q1", position: 0 } });
  expect(response.status()).toBe(403);
});

test("from the result of a paper, with its range, to a drill of the questions that were wrong", async ({ page }) => {
  test.slow();
  await premiumLearner(page, LIST);
  await expect(main(page).getByRole("heading", { name: "Take a mock exam first" })).toBeVisible();
  await checkAccessibility(page, "no weak spots yet");

  await finishPaper(page, "reading", [1, 2]);
  await page.goto(`/learn/${mock.id}-reading`);
  await expect(page.getByRole("heading", { name: "37 of 39 right" })).toBeVisible();
  await expect(main(page)).toContainText("About NCLC 9 or above");
  await expect(main(page)).toContainText("An estimate, not an official result.");
  expect(await main(page).innerText()).not.toMatch(/699|\d+ points/);
  await checkAccessibility(page, "a result with a range");
  await main(page).getByRole("link", { name: "practise your weak spots" }).click();

  await expect(main(page)).toContainText("You have 2 mistakes on your list");
  await checkAccessibility(page, "the list of weak spots");
  // By keyboard, as far as the drill goes.
  const answered = page.waitForResponse((response) => response.url().includes(`${LIST}/reading-third-1`) && response.ok());
  await main(page).getByRole("link", { name: /^The easier third/ }).press("Enter");
  await answered;
  await expect(button(page, "Start the drill")).toBeVisible();
  const [first, second] = questions("reading");
  // Nothing on the page says which option is right, or why.
  const html = await (await page.request.get(`${LIST}/reading-third-1`)).text();
  expect(html).toContain("Start the drill");
  for (const { why } of [first, second]) expect(html).not.toContain(JSON.stringify(why).slice(1, 40));
  await button(page, "Start the drill").press("Enter");

  await expect(page.getByRole("heading", { name: "Question 1 of 2" })).toBeFocused();
  await button(page, "Check").press("Enter");
  await expect(main(page)).toContainText("Choose an answer first.");
  await checkAccessibility(page, "a question of a drill");
  await page.getByRole("radio", { name: first.options[1], exact: true }).check();
  await button(page, "Check").press("Enter");
  const result = page.getByRole("group", { name: "Not right" });
  await expect(result).toBeFocused();
  for (const part of first.why.split(/[«»]/)) await expect(result).toContainText(part.trim());
  await expect(main(page).getByRole("radiogroup").locator("> *").filter({ hasText: first.options[0] })).toContainText("Right answer");
  await checkAccessibility(page, "an answer of a drill");
  await button(page, "Next question").press("Enter");

  // Without a connection nothing is lost: the same answer can be checked again.
  await expect(page.getByRole("heading", { name: "Question 2 of 2" })).toBeFocused();
  await page.getByRole("radio", { name: second.options[0], exact: true }).check();
  await page.route("**/api/weak-spots", (route) => route.abort());
  await button(page, "Check").click();
  await expect(main(page)).toContainText("your answer isn’t checked yet");
  await page.unroute("**/api/weak-spots");
  await button(page, "Check").click();
  await expect(page.getByRole("group", { name: "Right", exact: true })).toContainText("one more day");
  await button(page, "See how it went").click();
  await expect(page.getByRole("heading", { name: "1 of 2 right" })).toBeFocused();
  await checkAccessibility(page, "the end of a drill");

  await main(page).getByRole("link", { name: "Back to my weak spots" }).click();
  await expect(main(page)).toContainText("Done for today: 2 mistakes come back another day");
  await page.goto(`${LIST}/reading-third-1`);
  await expect(page.getByRole("heading", { name: "Nothing to practise here today" })).toBeVisible();
  // The paper's own result is as it was.
  await page.goto(`/learn/${mock.id}-reading`);
  await expect(page.getByRole("heading", { name: "37 of 39 right" })).toBeVisible();
  // Taking it again takes nothing off the list yet.
  await expect(main(page)).toContainText("your weak spots from this paper stay until you finish it");
  await button(page, "Take this paper again").click();
  await expect(button(page, "Start the paper")).toBeVisible();
  await page.goto(LIST);
  await expect(main(page)).toContainText("You have 2 mistakes on your list");
});

test("a recording of a drill plays once, also after a reload, and the daily page leads to the drills", async ({ page }) => {
  await useVoices(page, ["fr-CA"]);
  await premiumLearner(page);
  await finishPaper(page, "listening", [1]);
  await page.goto("/today");
  await expect(main(page).getByRole("link", { name: /Practise your weak spots/ })).toContainText("1 mistake to practise");
  await main(page).getByRole("link", { name: /Practise your weak spots/ }).click();
  await main(page).getByRole("link", { name: /^The easier third/ }).click();
  await button(page, "Start the drill").click();
  const play = button(page, "Play the recording");
  await expect(button(page, "Check")).toHaveCount(0);
  // The answers are in sight, but none can be sent before the recording, not even with Enter.
  const sent: string[] = [];
  page.on("request", (request) => void (request.url().endsWith("/api/weak-spots") && sent.push(request.url())));
  const option = page.getByRole("radio", { name: questions("listening")[0].options[1], exact: true });
  await option.check();
  await option.press("Enter");
  await option.evaluate((input: HTMLInputElement) => input.form!.requestSubmit());
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);
  await play.click();
  await expect(button(page, "Check")).toBeVisible();
  await expect(play).toHaveAttribute("aria-disabled", "true");
  const heard = (await spoken(page)).length;
  expect(heard).toBeGreaterThan(0);
  await play.click({ force: true });
  expect(await spoken(page)).toHaveLength(heard);
  await page.reload();
  await button(page, "Start the drill").click();
  await expect(play).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("radio", { name: questions("listening")[0].options[0], exact: true }).check();
  await button(page, "Check").click();
  await expect(page.getByRole("group", { name: "Right", exact: true })).toBeVisible();
  await checkAccessibility(page, "a recording of a drill, answered");
});

test("a paper that ends on its page gets its range from the server", async ({ page }) => {
  await premiumLearner(page, `/learn/${mock.id}-reading`);
  await button(page, "Start the paper").click();
  const steps = questions("reading");
  for (let i = 0; i < 20; i++) {
    await page.getByRole("radio", { name: steps[i].options[0], exact: true }).check();
    await button(page, "Next question").click();
  }
  await button(page, "Finish the paper now").click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "20 of 39 right" })).toBeFocused();
  await expect(main(page)).toContainText("Below NCLC 4");
  await expect(main(page)).toContainText("An estimate, not an official result.");
});
