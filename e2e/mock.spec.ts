import { expect, test, type Page } from "@playwright/test";
import course from "../content/course/course.json" with { type: "json" };
import { checkAccessibility } from "./helpers/accessibility";
import { probe } from "./helpers/bodies";
import { button, expectExaminerInView, lessonFile, premiumLearner, spoken, useMicrophone, useVoices } from "./helpers/course";
import { setStaff, textOf } from "./helpers/database";
import { newEmail, onSecondDevice, signIn } from "./helpers/sign-in";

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
  // The line above is on both pages, so wait for the next one.
  await expect(button(page, "Start the paper")).toBeVisible();
  await expect(page).toHaveTitle(/: reading/);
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
  // Also where the browser puts its own colours in place of ours.
  await page.emulateMedia({ forcedColors: "active" });
  const fill = (name: string) => page.getByRole("button", { name }).evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(await fill("Question 1, answered")).not.toBe(await fill("Question 39, no answer"));
  await page.emulateMedia({ forcedColors: "none" });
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
  // Three answers are too few for a range.
  await expect(main(page)).toContainText("You answered 3 of 39 questions. That is too few to estimate a level");
  expect(await main(page).innerText()).not.toMatch(/NCLC|\/ ?699|\d+ points/);
  await main(page).getByText("Question 2", { exact: true }).click();
  // Its text, the right option marked as such, and why.
  const opened = main(page).getByRole("listitem").filter({ has: page.getByText("Question 2", { exact: true }) });
  const second = steps[1];
  await expect(opened.getByRole("radiogroup").locator("> *").filter({ hasText: second.options[0] })).toContainText("Right answer");
  await expect(opened.getByRole("radiogroup").locator("> *").filter({ hasText: second.options[1] })).toContainText("Your answer");
  for (const part of second.why.split(/[«»]/)) await expect(opened).toContainText(part.trim());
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

test("without a French voice the start of a paper says so before the clock starts, with how to add one and a test", async ({ page }) => {
  await useVoices(page, ["en-US"]);
  await premiumLearner(page, paper("listening"));
  const check = page.getByRole("region", { name: "No French voice found on this device" });
  await expect(check).toContainText("Without a voice, this paper gives you the texts to read instead");
  await expect(button(page, "Start the paper")).toBeVisible();
  await check.getByText("How to add a French voice").click();
  for (const device of ["Windows", "Mac", "Android", "iPhone or iPad", "Chromebook"]) await expect(check.getByRole("term").filter({ hasText: device })).toBeVisible();
  await checkAccessibility(page, "how to add a French voice");
  await button(page, "Test the French voice").click();
  await expect(check.getByRole("status")).toContainText("Still no French voice.");
  await page.goto(paper("speaking"));
  await expect(check).toContainText("you read the examiner’s questions instead of hearing them");
  await page.goto(paper("reading"));
  await expect(button(page, "Start the paper")).toBeVisible();
  await page.waitForTimeout(2_500);
  await expect(check).toHaveCount(0);
});

test("with a French voice it can be tried before the paper", async ({ page }) => {
  await useVoices(page, ["fr-CA"]);
  await premiumLearner(page, paper("listening"));
  const check = page.getByRole("region", { name: "Test the sound first" });
  await button(page, "Test the French voice").click();
  await expect(check.getByRole("status")).toContainText("That was the French voice.");
  expect((await spoken(page)).length).toBeGreaterThan(0);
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
  await expect(main(page)).toContainText("No answer yet.");
  await page.getByRole("radio", { name: first.options[0], exact: true }).check();
  await checkAccessibility(page, "a question of the listening paper");
  await expect(main(page)).not.toContainText("No answer yet.");
  await button(page, "Next question").click();
  await expect(question(page, 2)).toBeFocused();
  await expect(page.getByRole("button", { name: /previous/i })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: second.options[0], exact: true })).toBeVisible();

  // It can be ended early, after a question.
  await button(page, "Finish the paper now").click();
  await expect(page.getByRole("dialog")).toContainText("38 questions have no answer, and will count as wrong.");
  await page.getByRole("dialog").getByRole("button", { name: "Keep listening" }).click();
  await expect(question(page, 2)).toBeVisible();
  await button(page, "Finish the paper now").click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "1 of 39 right" })).toBeVisible();
});

/** Ends the paper on the screen before its last question. */
async function finishNow(page: Page) {
  await button(page, "Finish the paper now").click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
}
/** Answers so many questions right, hearing each recording. */
async function hearAndAnswer(page: Page, from: number, to: number) {
  const steps = questions("listening");
  for (let number = from; number <= to; number++) {
    await expect(question(page, number)).toBeVisible();
    await button(page, "Play the recording").click();
    await expect(button(page, "Next question")).toBeVisible();
    await page.getByRole("radio", { name: steps[number - 1].options[0], exact: true }).check();
    await button(page, "Next question").click();
  }
}
/** Until this is turned off, every sound fails. Call after `useVoices`. */
const breakSound = (page: Page) =>
  page.addInitScript(() => {
    const speak = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = (utterance) => {
      if (sessionStorage.getItem("sound") === "off") setTimeout(() => utterance.onerror?.({ error: "synthesis-failed" } as SpeechSynthesisErrorEvent));
      else speak(utterance);
    };
  });
const sound = (page: Page, state: "on" | "off") => page.evaluate((state) => sessionStorage.setItem("sound", state), state);

test("a listening paper read on a device without a French voice is practice with text, on any device, and gives no level", async ({ page, browser }) => {
  await useVoices(page, ["en-US"]);
  await premiumLearner(page, paper("listening"));
  await button(page, "Start the paper").click();
  const steps = questions("listening");
  await expect(main(page)).toContainText("This device has no French voice, so here is the text to read instead.");
  await page.getByRole("radio", { name: steps[0].options[1], exact: true }).check();
  // In the middle of the paper, after a reload, what was read stays noted.
  await page.reload();
  await expect(main(page)).toContainText("here is the text to read instead");
  for (let i = 1; i < 21; i++) {
    await button(page, "Next question").click();
    await expect(question(page, i + 1)).toBeVisible();
    await page.getByRole("radio", { name: steps[i].options[0], exact: true }).check();
  }
  await finishNow(page);
  const check = async (page: Page) => {
    await expect(page.getByRole("heading", { name: "20 of 39 right" })).toBeVisible();
    await expect(main(page)).toContainText("Practice with text");
    await expect(main(page)).toContainText("you read 21 of 39 recordings as text");
    await expect(main(page)).not.toContainText(/NCLC|To work on this, go over/);
    await expect(main(page).locator("details")).toHaveCount(39);
  };
  await check(page);
  await checkAccessibility(page, "the result of a listening paper read as text");
  // Its mistake can be practised, and that doesn't turn the paper into one that was heard.
  const drilled = await page.request.put("/api/weak-spots", { data: { paper: `${mock.id}-listening`, step: steps[0].id, position: 0 } });
  expect(drilled.ok()).toBe(true);
  const second = await onSecondDevice(browser, page, paper("listening"));
  await check(second);
  await second.goto(`/learn/${mock.id}`);
  await expect(main(second)).toContainText("Done: 20 of 39 right, practice with text");
  await second.context().close();
});

test("one recording read after the sound failed takes the level away, and one that played on the second try doesn't", async ({ page }) => {
  await useVoices(page, ["fr-CA"]);
  await breakSound(page);
  await premiumLearner(page, paper("listening"));
  await button(page, "Start the paper").click();
  // It fails, and is then heard.
  await sound(page, "off");
  await button(page, "Play the recording").click();
  await expect(main(page)).toContainText("this paper counts as practice with text and gives no listening level");
  await sound(page, "on");
  await hearAndAnswer(page, 1, 20);
  await finishNow(page);
  await expect(page.getByRole("heading", { name: "20 of 39 right" })).toBeVisible();
  await expect(main(page)).toContainText(/NCLC \d/);
  await expect(main(page)).toContainText("An estimate, not an official result.");

  // Taken again, the first recording is read.
  await button(page, "Take this paper again").click();
  await button(page, "Start the paper").click();
  await sound(page, "off");
  await button(page, "Play the recording").click();
  await button(page, "Show the text instead").click();
  await expect(main(page)).toContainText("Here is the text, because the sound didn’t play.");
  await sound(page, "on");
  await button(page, "Next question").click();
  await hearAndAnswer(page, 2, 21);
  await finishNow(page);
  await expect(page.getByRole("heading", { name: "20 of 39 right" })).toBeVisible();
  await expect(main(page)).toContainText("you read 1 of 39 recordings as text");
  await expect(main(page)).not.toContainText("NCLC");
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

test("a paper whose time ran out while its page was closed ends as soon as it is opened again", async ({ page }) => {
  await premiumLearner(page, paper("reading"));
  await button(page, "Start the paper").click();
  await page.getByRole("radio", { name: questions("reading")[0].options[0], exact: true }).check();
  await page.goto("/learn");
  // As if it had been closed for more than an hour.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.endsWith("-reading") && name.includes(":mock:"))!;
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), endsAt: Date.now() - 60_000 }));
  });
  await page.goto(paper("reading"));
  await expect(page.getByRole("heading", { name: "1 of 39 right" })).toBeVisible();
  await expect(main(page)).toContainText("The time ran out, so the paper ended with the answers you had.");
});

test("taking the writing paper again shows the texts that were just written, before it empties them", async ({ page }) => {
  const email = await premiumLearner(page, paper("writing"));
  const box = page.getByRole("textbox", { name: "Your text" });
  for (const [first, second] of [["Bonjour Clara", "Mon opinion"], ["Salut Nora", "Mon avis"]]) {
    await button(page, "Start the paper").click();
    await expect(box).toHaveValue("");
    await box.fill(first);
    await button(page, "Go on to task 2").click();
    await expect(box).toHaveValue("");
    await box.fill(second);
    await button(page, "Task 3").click();
    await button(page, "Finish the paper").click();
    await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
    await expect.poll(() => textOf(email, `${mock.id}-writing`, "w1")).toBe(first);
    await button(page, "Take this paper again").click();
    await expect(button(page, "Start the paper")).toBeVisible();
    const warnings = main(page).getByText(/is emptied when you start/);
    await expect(warnings).toHaveCount(2);
    for (const [i, text] of [first, second].entries()) {
      await warnings.nth(i).click();
      await expect(main(page).getByText(text, { exact: true })).toBeVisible();
    }
    // Nothing is gone before the start.
    expect(textOf(email, `${mock.id}-writing`, "w1")).toBe(first);
  }
  await checkAccessibility(page, "the start of a writing paper with old texts");
});

test("a text of a finished paper that was changed on two devices can be chosen and saved", async ({ page, browser }) => {
  const email = await premiumLearner(page, paper("writing"));
  await button(page, "Start the paper").click();
  await page.route("**/api/course/**/work**", (route) => route.abort());
  const box = page.getByRole("textbox", { name: "Your text" });
  await box.fill("From the laptop");
  const phone = await onSecondDevice(browser, page, paper("writing"));
  await button(phone, "Start the paper").click();
  await phone.getByRole("textbox", { name: "Your text" }).fill("From the phone");
  await expect.poll(() => textOf(email, `${mock.id}-writing`, "w1")).toBe("From the phone");
  await phone.context().close();
  await button(page, "Task 3").click();
  await button(page, "Finish the paper").click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "0 of 3 tasks done" })).toBeVisible();
  await page.unroute("**/api/course/**/work**");
  await page.goto("/learn");
  await page.getByRole("link", { name: "Choose which text to keep" }).click();
  await expect(main(page)).toContainText("From the phone");
  await checkAccessibility(page, "the choice between two texts of a paper");
  await button(page, "Keep the text on this screen").click();
  await expect.poll(() => textOf(email, `${mock.id}-writing`, "w1")).toBe("From the laptop");
  await expect(page.getByRole("link", { name: "Choose which text to keep" })).toHaveCount(0);
});

test("several texts of a paper changed on two devices: each has its own choice, one notice, and starting settles them all", async ({ page, browser }) => {
  const email = await premiumLearner(page, paper("writing"));
  const write = async (page: Page, words: string) => {
    const box = page.getByRole("textbox", { name: "Your text" });
    await button(page, "Task 1").click();
    await box.fill(`${words} 1`);
    await button(page, "Task 2").click();
    await box.fill(`${words} 2`);
  };
  const stored = (text: string) => expect.poll(() => [textOf(email, `${mock.id}-writing`, "w1"), textOf(email, `${mock.id}-writing`, "w2")]).toEqual([`${text} 1`, `${text} 2`]);
  await button(page, "Start the paper").click();
  await write(page, "First");
  await stored("First");
  const phone = await onSecondDevice(browser, page, paper("writing"));
  await button(phone, "Start the paper").click();
  // This page ends its sitting without a connection for texts, and comes to the start of the next one.
  await page.route("**/api/course/**/work**", (route) => route.abort());
  await write(page, "Laptop");
  await write(phone, "Phone");
  await stored("Phone");
  await phone.context().close();
  await button(page, "Task 3").click();
  await button(page, "Finish the paper").click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
  const offline = main(page).getByText(/No connection right now/);
  await expect(offline).toHaveCount(1);
  await button(page, "Take this paper again").click();
  await expect(button(page, "Start the paper")).toBeVisible();
  await expect(offline).toHaveCount(1);
  // The other texts are found only now, after the page has come.
  await page.unroute("**/api/course/**/work**");
  await page.evaluate(() => void dispatchEvent(new Event("online")));
  for (const task of [1, 2]) await expect(main(page).getByRole("heading", { name: `This text for task ${task} was also changed on another device` })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Choose which text to keep" })).toHaveCount(0);
  const ids = await page.locator("[id]").evaluateAll((all) => all.map(({ id }) => id));
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  await checkAccessibility(page, "two choices at the start of a writing paper");
  await button(page, "Start the paper").click();
  await expect.poll(() => textOf(email, `${mock.id}-writing`, "w1") + textOf(email, `${mock.id}-writing`, "w2")).toBe("");
  for (const task of ["Task 2", "Task 1"]) {
    await button(page, task).click();
    await expect(page.getByRole("textbox", { name: "Your text" })).toHaveValue("");
    await expect(main(page)).not.toContainText("also changed on another device");
  }
});

test("the writing paper keeps the three texts, and ends with checks and model answers", async ({ page }) => {
  await premiumLearner(page, paper("writing"));
  const { steps } = lessonFile(`${mock.id}-writing`);
  await button(page, "Start the paper").click();
  const box = page.getByRole("textbox", { name: "Your text" });
  // As long as the task asks for. The second one is only started.
  const long = `Bonjour Clara ${Array.from({ length: 70 }, () => "ici").join(" ")}`;
  await box.fill(long);
  await button(page, "Go on to task 2").click();
  await expect(page.getByRole("heading", { name: "Task 2" })).toBeFocused();
  await expect(box).toHaveValue("");
  await box.fill("Mon opinion");
  await button(page, "Task 1").click();
  await expect(box).toHaveValue(long);
  await checkAccessibility(page, "the writing paper");
  // Where the browser puts its own colours in place of ours, the current task still shows.
  await page.emulateMedia({ forcedColors: "active" });
  const line = (name: string) => button(page, name).evaluate((element) => getComputedStyle(element).textDecorationLine);
  expect([await line("Task 1"), await line("Task 2")]).toEqual(["underline", "none"]);
  await page.emulateMedia({ forcedColors: "none" });
  await button(page, "Task 3").click();
  // The two documents are long: beside the text on a wide screen, and the clock is always in sight.
  const edges = () => page.evaluate(() => [document.querySelector("textarea")!, document.querySelector(".beside > p")!].map((element) => element.getBoundingClientRect()).map(({ top, left }) => [Math.round(top), Math.round(left)]));
  await page.setViewportSize({ width: 1280, height: 800 });
  const [[boxTop, boxLeft], [taskTop, taskLeft]] = await edges();
  expect(boxLeft).toBeGreaterThan(taskLeft + 400);
  expect(boxTop - taskTop).toBeLessThan(120);
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await expect(page.getByRole("timer")).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  await button(page, "Finish the paper").click();
  await expect(page.getByRole("dialog")).toContainText("1 task has no text yet");
  await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "1 of 3 tasks done" })).toBeVisible();
  await expect(main(page)).toContainText("Bonjour Clara");
  await expect(main(page)).toContainText("2 words");
  await expect(main(page).getByText(/^Started, not done: the task asks for at least/)).toHaveCount(1);
  await expect(main(page)).toContainText("There is no text for this task.");
  for (const step of steps) if (step.type === "write") await expect(main(page)).toContainText(step.modelAnswer.split("\n")[0].slice(0, 12));
  await expectNoLevel(page);
  await checkAccessibility(page, "the result of the writing paper");
});

test("the speaking paper records on this page only, and gives the recordings back at the end", async ({ page }) => {
  await useMicrophone(page);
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

test("on any screen, what the examiner asks is in sight while its clock runs", async ({ page }) => {
  test.slow();
  await useMicrophone(page);
  // The same on every computer, whatever voices it has.
  await useVoices(page, ["en-US"]);
  await premiumLearner(page, "/learn");
  for (const { id } of course.mocks) {
    const [step] = lessonFile(`${id}-speaking`).steps;
    if (step.type !== "speak") throw new Error("Not a speaking task");
    for (const [width, height] of [[375, 667], [390, 844], [320, 256], [640, 400], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await page.goto(`/learn/${id}-speaking`);
      // It is running already the next time.
      if (height === 667) await button(page, "Start the paper").click();
      await button(page, "Record").press("Enter");
      await expectExaminerInView(page, step.questions![0].text, `${id} at ${width} x ${height}`);
    }
  }
});

test("the next question of the examiner comes into view too, wherever the learner has scrolled", async ({ page }) => {
  await useMicrophone(page);
  // A real voice of this computer would speak in real time, and the clock below doesn't.
  await useVoices(page, ["en-US"]);
  await page.clock.install();
  await premiumLearner(page, paper("speaking"));
  const [step] = lessonFile(`${mock.id}-speaking`).steps;
  if (step.type !== "speak") throw new Error("Not a speaking task");
  await button(page, "Start the paper").click();
  await button(page, "Record").click();
  await expectExaminerInView(page, step.questions![0].text, "question 1");
  await page.evaluate(() => scrollTo(0, 0));
  // The time to read it, then the time to answer it.
  for (let i = 0; i < 45 && !(await main(page).getByText("Question 2 of").isVisible()); i++) await page.clock.runFor(1_000);
  await expectExaminerInView(page, step.questions![1].text, "question 2");
  await expect(page.getByRole("timer").or(page.getByText("Read the question"))).toBeInViewport();
});

test("every mock exam stands under its title after its own module, and staff can read its papers", async ({ page }) => {
  const email = await premiumLearner(page);
  for (const { id, title, after } of course.mocks) {
    const before = course.modules.find(({ id }) => id === after)!;
    const group = main(page).locator("ol > li").filter({ has: page.getByRole("heading", { name: before.title }) });
    const link = group.getByRole("link", { name: title });
    // Several may stand after one module: a second click would close it again.
    if (!(await link.isVisible())) await main(page).getByRole("heading", { name: before.title }).click();
    await expect(link).toHaveAttribute("href", `/learn/${id}`);
  }
  // Learners see titles, never file names.
  expect(await main(page).innerText()).not.toMatch(/x0\d/);
  setStaff(email);
  await page.goto("/admin/content");
  for (const { title } of course.mocks) await expect(main(page).getByRole("heading", { name: title })).toBeVisible();
  await page.goto(`/admin/content/${mock.id}-reading`);
  await expect(main(page)).toContainText(questions("reading")[0].options[0]);
});
