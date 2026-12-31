import { expect, test, type Page } from "@playwright/test";
import course from "../content/course/course.json" with { type: "json" };
import { checkAccessibility } from "./helpers/accessibility";
import { probe } from "./helpers/bodies";
import { button, lessonFile, premiumLearner, spoken, useVoices } from "./helpers/course";
import { setStaff } from "./helpers/database";
import { newEmail, signIn } from "./helpers/sign-in";

const [mock] = course.mocks;
const paper = (skill: string) => `/learn/${mock.id}-${skill}`;
const main = (page: Page) => page.getByRole("main");
const INVENTED = "are invented for practice and are not real facts or rules";
const NO_LEVEL = "This is practice, not an exam score or an NCLC level: only the real exam gives one.";
const question = (page: Page, number: number) => page.getByRole("heading", { name: `Question ${number} of 39`, exact: true });

/** Nothing on the page may read as a score or a level, apart from the line that says there is none. */
async function expectNoLevel(page: Page) {
  const text = await main(page).innerText();
  expect(text).toContain(NO_LEVEL);
  expect(text.replaceAll(NO_LEVEL, "")).not.toMatch(/NCLC|\/ ?699|\d+ points/);
}

/** The steps of a paper of questions, as its file has them: the right answer first. */
function questions(skill: "listening" | "reading") {
  return lessonFile(`${mock.id}-${skill}`).steps.map((step) => {
    if (step.type !== "listen" && step.type !== "read") throw new Error("Not a question");
    return step;
  });
}

test.use({ viewport: { width: 390, height: 844 } });

test("without premium a mock exam is on the course page, and nothing of its papers is sent", async ({ page }) => {
  await signIn(page, newEmail(), "/learn");
  await main(page).getByRole("heading", { name: course.modules.find(({ id }) => id === mock.after)!.title }).click();
  const link = main(page).getByRole("link", { name: mock.title });
  await expect(link).toHaveAttribute("href", `/learn/${mock.id}`);
  for (const path of [`/learn/${mock.id}`, paper("reading")]) {
    const html = await (await page.goto(path))!.text();
    await expect(page.getByRole("link", { name: "See what premium adds" })).toBeVisible();
    for (const { text } of questions("reading").map((step) => ({ text: step.type === "read" ? step.text : "" })).slice(0, 5)) expect(html).not.toContain(probe(text));
  }
});

test("the reading paper: any order, kept over a reload, then the result by thirds with every explanation", async ({ page }) => {
  test.setTimeout(90_000);
  await premiumLearner(page, `/learn/${mock.id}`);
  await expect(main(page)).toContainText(INVENTED);
  await expectNoLevel(page);
  await checkAccessibility(page, "a mock exam");
  await main(page).getByRole("link", { name: /^Reading/ }).click();
  await expect(main(page)).toContainText(INVENTED);
  await checkAccessibility(page, "the start of a paper");
  await button(page, "Start the paper").click();
  const steps = questions("reading");
  await expect(question(page, 1)).toBeFocused();
  await expect(page.getByRole("timer")).toBeVisible();
  const choose = (i: number, option: number) => page.getByRole("radio", { name: steps[i].options[option], exact: true }).check();
  await choose(0, 0);
  await button(page, "Next question").click();
  await choose(1, 1);
  // Nothing says whether that was right.
  await expect(main(page)).not.toContainText(/Not yet|Not right|Right/);
  await checkAccessibility(page, "a question of the reading paper");
  await page.getByRole("button", { name: "Question 39, no answer" }).click();
  await expect(question(page, 39)).toBeFocused();
  await choose(38, 0);
  await page.reload();
  await expect(question(page, 39)).toBeVisible();
  await expect(page.getByRole("radio", { name: steps[38].options[0], exact: true })).toBeChecked();
  await expect(page.getByRole("button", { name: "Question 1, answered" })).toBeVisible();

  await button(page, "Finish the paper").click();
  await expect(page.getByRole("dialog")).toContainText("36 questions have no answer");
  await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "2 of 39 right" })).toBeFocused();
  await expect(main(page)).toContainText("The easier third, questions 1 to 13: 1 of 13");
  await expect(main(page)).toContainText("The harder third, questions 27 to 39: 1 of 13");
  await expectNoLevel(page);
  await main(page).getByText("Question 2", { exact: true }).click();
  await expect(main(page).getByText("Why this is the answer").or(main(page).locator("mark")).or(main(page).getByRole("radio")).first()).toBeVisible();
  await checkAccessibility(page, "the result of the reading paper");

  // It is kept like a lesson, and shows with the other results.
  await expect(async () => {
    await page.goto(`/learn/${mock.id}`);
    await expect(main(page).getByRole("link", { name: /^Reading/ })).toContainText("Done: 2 of 39 right", { timeout: 1_000 });
  }).toPass();
  await page.goto("/progress");
  await expect(main(page)).toContainText("Reading: Done: 2 of 39 right");
  await page.goto(paper("reading"));
  await button(page, "Take this paper again").click();
  await expect(button(page, "Start the paper")).toBeVisible();
});

test("the listening paper plays each recording once and never goes back, also after a reload", async ({ page }) => {
  await useVoices(page, ["fr-CA"]);
  await premiumLearner(page, paper("listening"));
  await button(page, "Start the paper").click();
  const [first, second] = questions("listening");
  await expect(page.getByRole("radio")).toHaveCount(4);
  await expect(button(page, "Next question")).toHaveCount(0);
  const play = button(page, "Play the recording");
  await play.click();
  await expect(button(page, "Next question")).toBeVisible();
  await expect(play).toHaveAttribute("aria-disabled", "true");
  const heard = (await spoken(page)).length;
  expect(heard).toBeGreaterThan(0);
  await play.click({ force: true });
  expect(await spoken(page)).toHaveLength(heard);
  await page.reload();
  await expect(play).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("radio", { name: first.options[0], exact: true }).check();
  await checkAccessibility(page, "a question of the listening paper");
  await button(page, "Next question").click();
  await expect(question(page, 2)).toBeFocused();
  await expect(page.getByRole("button", { name: /previous/i })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: second.options[0], exact: true })).toBeVisible();
});

test("the clock warns, and ends the paper with the answers given so far, with the learner's extra time", async ({ page }) => {
  await premiumLearner(page, "/account");
  await page.getByRole("radio", { name: /25/ }).check();
  await button(page, "Save").first().click();
  await expect(main(page).getByRole("status").filter({ hasText: /saved/i }).first()).toBeVisible();
  await page.clock.install();
  await page.goto(paper("reading"));
  // An hour and a quarter in place of an hour.
  await expect(page.getByRole("heading", { name: "1 hour 15 minutes, against the clock" })).toBeVisible();
  await button(page, "Start the paper").click();
  await page.getByRole("radio", { name: questions("reading")[0].options[0], exact: true }).check();
  await page.clock.fastForward("01:10:01");
  await expect(main(page).getByRole("status").filter({ hasText: "5 minutes left" })).toBeVisible();
  await page.clock.fastForward("00:20");
  await page.clock.fastForward("03:40");
  await expect(main(page).getByRole("status").filter({ hasText: "1 minute left" })).toBeVisible();
  await page.clock.fastForward("01:10");
  await expect(page.getByRole("heading", { name: "1 of 39 right" })).toBeVisible();
  await expect(main(page)).toContainText("The time ran out, so the paper ended with the answers you had.");
  await expect(main(page)).toContainText("You had 25% extra time.");
});

test("the writing paper keeps the three texts, and ends with checks and model answers", async ({ page }) => {
  await premiumLearner(page, paper("writing"));
  const { steps } = lessonFile(`${mock.id}-writing`);
  await button(page, "Start the paper").click();
  const box = page.getByRole("textbox", { name: "Your text" });
  await box.fill("Bonjour Clara");
  await button(page, "Go on to task 2").click();
  await expect(page.getByRole("heading", { name: "Task 2" })).toBeFocused();
  await expect(box).toHaveValue("");
  await box.fill("Mon opinion");
  await button(page, "Task 1").click();
  await expect(box).toHaveValue("Bonjour Clara");
  await checkAccessibility(page, "the writing paper");
  await button(page, "Task 3").click();
  await button(page, "Finish the paper").click();
  await expect(page.getByRole("dialog")).toContainText("1 task has no text yet");
  await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "2 of 3 tasks done" })).toBeVisible();
  await expect(main(page)).toContainText("Bonjour Clara");
  await expect(main(page)).toContainText("2 words");
  await expect(main(page)).toContainText("There is no text for this task.");
  for (const step of steps) if (step.type === "write") await expect(main(page)).toContainText(step.modelAnswer.split("\n")[0].slice(0, 12));
  await expectNoLevel(page);
  await checkAccessibility(page, "the result of the writing paper");
});

test("the speaking paper records on this page only, and gives the recordings back at the end", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const [sound, output] = [context.createOscillator(), context.createMediaStreamDestination()];
      sound.connect(output);
      sound.start();
      return output.stream;
    };
  });
  await premiumLearner(page, paper("speaking"));
  const { steps } = lessonFile(`${mock.id}-speaking`);
  await button(page, "Start the paper").click();
  const sent: string[] = [];
  page.on("request", (request) => sent.push(request.headers()["content-type"] ?? ""));
  await expect(page.getByRole("heading", { name: "Task 1 of 3" })).toBeVisible();
  // Ideas and model answers wait for the end.
  for (const step of steps) if (step.type === "speak") await expect(main(page)).not.toContainText(step.ideas[0]);
  await button(page, "Record").click();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await page.waitForTimeout(1_200);
  await button(page, "Stop").click();
  await button(page, "Go on to task 2").click();
  await expect(page.getByRole("heading", { name: "Task 2 of 3" })).toBeFocused();
  await checkAccessibility(page, "the speaking paper");
  await button(page, "Skip this task").click();
  await button(page, "Skip this task").click();
  await expect(page.getByRole("heading", { name: "1 of 3 tasks done" })).toBeVisible();
  await expect(button(page, "Play my recording of task 1")).toBeVisible();
  await expect(page.getByRole("group", { name: "Check your answer to task 1" })).toBeVisible();
  await expect(main(page).getByText("You skipped this task.")).toHaveCount(2);
  await expectNoLevel(page);
  await checkAccessibility(page, "the result of the speaking paper");
  expect(sent.filter((type) => /audio|multipart|octet/.test(type))).toEqual([]);
});

test("every mock exam stands under its title after its own module, and staff can read its papers", async ({ page }) => {
  const email = await premiumLearner(page);
  for (const { id, title, after } of course.mocks) {
    const before = course.modules.find(({ id }) => id === after)!;
    const group = main(page).locator("ol > li").filter({ has: page.getByRole("heading", { name: before.title }) });
    await main(page).getByRole("heading", { name: before.title }).click();
    await expect(group.getByRole("link", { name: title })).toHaveAttribute("href", `/learn/${id}`);
  }
  // Learners see titles, never file names.
  expect(await main(page).innerText()).not.toMatch(/x0\d/);
  setStaff(email);
  await page.goto("/admin/content");
  for (const { title } of course.mocks) await expect(main(page).getByRole("heading", { name: title })).toBeVisible();
  await page.goto(`/admin/content/${mock.id}-reading`);
  await expect(main(page)).toContainText(questions("reading")[0].options[0]);
});
