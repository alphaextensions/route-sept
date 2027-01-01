import { readdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { localDay } from "@/components/course/api";
import { addDays } from "@/lib/course/review";
import { formatDay } from "@/lib/format-date";
import { SITE_TIME_ZONE } from "@/lib/site-time";
import { checkAccessibility } from "./helpers/accessibility";
import { collectBodies, probe } from "./helpers/bodies";
import { button, lessonFile, result } from "./helpers/course";
import { answerRequestOf, endPremium, givePremium, requestOf } from "./helpers/database";
import { emailedLink, askForLink, newEmail, openLink, signIn } from "./helpers/sign-in";
import course from "../content/course/course.json" with { type: "json" };

test.use({ viewport: { width: 390, height: 844 } });

const ids = readdirSync(new URL("../content/course/lessons/", import.meta.url)).map((name) => name.replace(".json", "")).filter((id) => id.startsWith("m"));
const files = ids.map((id) => ({ ...lessonFile(id), id }));
const lessons = files.filter(({ id }) => !id.endsWith("-check"));
const minutes = files.reduce((sum, file) => sum + file.minutes, 0);
const count = (list: typeof files, type: string) => list.reduce((sum, { steps }) => sum + steps.filter((step) => step.type === type).length, 0);
const phrases = (list: typeof files) => list.reduce((sum, file) => sum + file.phrases.length, 0);

const main = (page: Page) => page.getByRole("main");
const access = (page: Page) => page.locator("#access");
const requestForm = (page: Page) => access(page).getByRole("button", { name: "Send my request" });

/** Every text of a step: its prompt, options, explanation, script, model answer and the rest. */
function textsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return value !== null && typeof value === "object" ? Object.values(value).flatMap(textsOf) : [];
}

async function learner(page: Page): Promise<string> {
  const email = newEmail();
  await signIn(page, email, "/pricing");
  return email;
}

test("a visitor sees every module and lesson, and opens one", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("See the whole course before you decide");
  const outline = page.getByRole("region", { name: "Every module, every lesson" });
  await expect(outline.locator("details")).toHaveCount(course.modules.length);
  await expect(outline.getByText(course.modules[0].lessons[0].goal)).toBeVisible();

  const [, second] = course.modules;
  await expect(outline.getByText(second.lessons[1].goal)).toBeHidden();
  await outline.getByRole("heading", { name: second.title }).click();
  for (const { title, goal } of second.lessons) {
    await expect(outline.getByText(title, { exact: true })).toBeVisible();
    await expect(outline.getByText(goal)).toBeVisible();
  }
  await checkAccessibility(page, "pricing, signed out");
});

test("the numbers are those of the lesson files", async ({ page }) => {
  await page.goto("/pricing");
  const hours = Math.round(minutes / 60);
  await expect(main(page)).toContainText(
    `${lessons.length} lessons and ${files.length - lessons.length} checkpoints for TCF Canada, about ${hours} hours of work`,
  );
  const free = files.filter(({ id }) => id.startsWith("m01-"));
  const row = async (name: string) => (await page.getByRole("row", { name }).getByRole("cell").allTextContents()).map(Number);
  expect(await row("Lessons")).toEqual([4, lessons.length]);
  expect(await row("Checkpoints")).toEqual([1, files.length - lessons.length]);
  expect(await row("Writing tasks")).toEqual([count(free, "write"), count(files, "write")]);
  expect(await row("Speaking tasks")).toEqual([count(free, "speak"), count(files, "speak")]);
  expect(await row("Phrases")).toEqual([phrases(free), phrases(files)]);

  await page.goto("/");
  await expect(page.locator("#course")).toContainText(`${course.modules.length} modules and ${lessons.length} lessons, about ${hours} hours`);
});

test("it says what the course is not, and names no price", async ({ page }) => {
  await page.goto("/pricing");
  const honest = page.getByRole("region", { name: "What this course is and isn’t" });
  for (const text of ["can’t promise a score", "not recorded actors", "No teacher reads or marks your text", "Nothing is sent, and nothing is marked", "no teacher has reviewed it yet"]) {
    await expect(honest).toContainText(text);
  }
  await expect(main(page)).toContainText("Premium has no price yet");
  await expect(main(page)).toContainText("nothing is charged");
  expect(await main(page).innerText()).not.toMatch(/[$€£]/);
});

test("a visitor tries two real steps of the free module, and no premium lesson is sent", async ({ page }) => {
  const sent = collectBodies(page, ["/"]);
  await page.goto("/pricing");
  const piece = page.getByRole("region", { name: "Try a piece of a lesson" });
  await piece.getByRole("button", { name: "Continue" }).click();
  const choice = lessonFile("m01-l2").steps.find(({ id }) => id === "c2")!;
  if (choice.type !== "choice") throw new Error("The sample is no longer a choice");
  await expect(piece.getByRole("heading", { name: choice.prompt })).toBeFocused();
  await piece.getByRole("radio", { name: choice.options[1] }).check();
  await button(page, "Check").click();
  await expect(result(page).getByRole("heading")).toHaveText("Not yet");
  await checkAccessibility(page, "pricing, the sample answered");
  await button(page, "Try again").click();
  await piece.getByRole("radio", { name: choice.options[0] }).check();
  await button(page, "Check").click();
  await expect(result(page).getByRole("heading")).toHaveText("Right");
  await button(page, "Continue").click();
  await expect(piece.getByRole("heading", { name: "That was 2 of the" })).toBeFocused();
  await expect(piece.getByRole("link", { name: "Take the whole lesson, free" })).toHaveAttribute("href", "/learn/m01-l2");

  const bodies = await sent();
  // The search works: what the page does show is found.
  const holds = (text: string) => bodies.some((body) => body.text.includes(probe(text)));
  expect(holds(choice.why)).toBe(true);
  for (const text of [choice.prompt, choice.options[0]]) expect(holds(text), text).toBe(true);
  // What the page may say: the outline, and the free steps it shows.
  const shown = JSON.stringify([course, lessonFile("m01-l2")]);
  const premium = files.filter(({ id }) => !id.startsWith("m01-")).flatMap(({ steps }) => steps.flatMap(textsOf));
  const checked = premium.filter((text) => probe(text).length > 20 && !shown.includes(probe(text)));
  expect(checked.length).toBeGreaterThan(1000);
  expect(checked.filter(holds)).toEqual([]);
});

test("a visitor who wants to ask signs in and comes back to the form", async ({ page }) => {
  await page.goto("/pricing");
  await expect(main(page).getByRole("link", { name: "Start the first lesson, free" })).toHaveAttribute("href", "/learn/m01-l1");
  await expect(requestForm(page)).toHaveCount(0);
  await access(page).getByRole("link", { name: "Sign in and ask" }).click();
  const email = newEmail();
  await askForLink(page, email);
  await openLink(page, await emailedLink(page, email));
  await expect(page).toHaveURL("/pricing#access");
  await expect(page.getByRole("heading", { name: "Send a request" })).toBeInViewport();
  await expect(requestForm(page)).toBeVisible();
});

test("a free learner sends one request, sees it waiting, and can't send a second", async ({ page }) => {
  const email = await learner(page);
  // The same page in another tab, which won't know of the request.
  const other = await page.context().newPage();
  await other.goto("/pricing");
  await expect(requestForm(other)).toBeVisible();

  await checkAccessibility(page, "pricing, the form");
  await page.getByLabel("Why would you like access?").fill("My exam is close.\nSpeaking is hard.");
  await page.getByLabel("Exam date").fill(addDays(localDay(), -3));
  await requestForm(page).click();
  await expect(access(page).getByRole("alert")).toContainText("This day has already passed.");
  await expect(page.getByLabel("Exam date")).toBeFocused();
  await expect(page.getByLabel("Why would you like access?")).toHaveValue("My exam is close.\nSpeaking is hard.");
  expect(requestOf(email)).toBeNull();

  const exam = addDays(localDay(), 90);
  await page.getByLabel("Exam date").fill(exam);
  await requestForm(page).click();
  const waiting = access(page).getByRole("heading", { name: "Your request is waiting" });
  await expect(waiting).toBeFocused();
  await expect(access(page)).toContainText(`You asked for premium on ${formatDay(new Date().toISOString())}`);
  await expect(requestForm(page)).toHaveCount(0);
  expect(requestOf(email)).toEqual({ note: "My exam is close.\nSpeaking is hard.", waiting: true });
  await checkAccessibility(page, "pricing, waiting");

  await other.getByLabel("Why would you like access?").fill("A second one");
  await requestForm(other).click();
  await expect(access(other).getByRole("heading", { name: "Your request is waiting" })).toBeFocused();
  expect(requestOf(email)!.note).toBe("My exam is close.\nSpeaking is hard.");
  await other.close();

  await page.goto("/account");
  await expect(page.getByLabel("Exam date")).toHaveValue(exam);
  await expect(page.getByRole("region", { name: "Your access" })).toContainText("Your request is waiting for a person to answer it");
});

test("a declined learner is told so, and can ask again after a week", async ({ page }) => {
  const email = await learner(page);
  await requestForm(page).click();
  await expect(access(page).getByRole("heading", { name: "Your request is waiting" })).toBeVisible();
  answerRequestOf(email, false);
  await page.reload();
  await expect(access(page).getByRole("heading", { name: "The answer to your request" })).toBeVisible();
  await expect(access(page)).not.toContainText("Send a short request");
  await expect(access(page).getByRole("link", { name: "Go to the free module" })).toHaveAttribute("href", "/learn");
  await expect(access(page)).toContainText(`You can ask again from ${formatDay(new Date(Date.now() + 7 * 86_400_000).toISOString())}`);
  await expect(requestForm(page)).toHaveCount(0);
  await checkAccessibility(page, "pricing, declined");
  await page.goto("/account");
  await expect(page.getByRole("region", { name: "Your access" })).toContainText("We couldn’t give you premium this time.");
});

test("a learner whose request is accepted has the whole course, and so has one who was given it", async ({ page }) => {
  const email = await learner(page);
  await requestForm(page).click();
  await expect(access(page).getByRole("heading", { name: "Your request is waiting" })).toBeVisible();
  answerRequestOf(email, true);
  await page.reload();
  await expect(main(page)).toContainText("You have premium until");
  await expect(access(page)).toContainText("We said yes to your request.");
  await expect(requestForm(page)).toHaveCount(0);
  await checkAccessibility(page, "pricing, premium");
  await access(page).getByRole("link", { name: "Go to the course" }).click();
  await expect(page).toHaveURL("/learn");

  await page.context().clearCookies();
  givePremium(await learner(page));
  await page.reload();
  await expect(access(page).getByRole("heading", { name: "You have premium" })).toBeVisible();
  await expect(access(page)).not.toContainText("We said yes");
});

test("a learner whose access is over reads when it ended, also after a no", async ({ page }) => {
  const today = formatDay(new Date().toISOString(), SITE_TIME_ZONE);
  const email = await learner(page);
  await requestForm(page).click();
  await expect(access(page).getByRole("heading", { name: "Your request is waiting" })).toBeVisible();
  answerRequestOf(email, false, 8);
  await page.reload();
  // The week is over, so they can ask again.
  await expect(access(page)).toContainText("We couldn’t give you premium this time.");
  await expect(requestForm(page)).toBeVisible();

  givePremium(email);
  endPremium(email);
  await page.reload();
  await expect(access(page).getByRole("heading", { name: "Your premium has ended" })).toBeVisible();
  await expect(access(page)).toContainText(`Your premium access ended on ${today}`);
  await expect(access(page)).not.toContainText("We couldn’t give you premium");
  await expect(requestForm(page)).toBeVisible();
  await checkAccessibility(page, "pricing, access over");
  await page.goto("/account");
  await expect(page.getByRole("region", { name: "Your access" })).toContainText(`Your premium access ended on ${today}`);
});

test("a longer text is refused beside its field, and sending keeps the focus and sends once", async ({ page }) => {
  const email = await learner(page);
  const note = page.getByLabel("Why would you like access?");
  await note.evaluate((field) => field.removeAttribute("maxlength"));
  await note.fill("x".repeat(501));
  await requestForm(page).click();
  await expect(note).toBeFocused();
  await expect(note).toHaveAttribute("aria-invalid", "true");
  await expect(note).toHaveAccessibleDescription(/Please keep it to 500 characters\. Yours has 501\./);
  await expect(note).toHaveValue("x".repeat(501));

  await note.fill("Short");
  let posts = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/pricing", async (route) => {
    if (route.request().method() === "POST") {
      posts++;
      await held;
    }
    await route.continue();
  });
  await requestForm(page).press("Enter");
  const sending = access(page).getByRole("button", { name: "Sending…" });
  await expect(sending).toBeFocused();
  await expect(sending).toHaveAttribute("aria-disabled", "true");
  await sending.press("Enter");
  release();
  await expect(access(page).getByRole("heading", { name: "Your request is waiting" })).toBeFocused();
  expect(posts).toBe(1);
  expect(requestOf(email)).toEqual({ note: "Short", waiting: true });
});

test("signed out while writing, the learner keeps the text and is told", async ({ page }) => {
  await learner(page);
  await page.getByLabel("Why would you like access?").fill("Still here");
  await page.context().clearCookies();
  await requestForm(page).click();
  await expect(access(page).getByRole("alert")).toContainText("You are signed out");
  await expect(page.getByLabel("Why would you like access?")).toHaveValue("Still here");
  await expect(access(page).getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/sign-in?next=%2Fpricing%23access");
});

test("the landing page sends a visitor to the free start and a learner to their day", async ({ page }) => {
  await page.goto("/");
  await expect(main(page).getByRole("link", { name: "Take the initial test" })).toHaveCount(2);
  await expect(main(page).getByRole("link", { name: "Open today’s plan" })).toHaveCount(0);
  const course = page.locator("#course");
  await expect(course.getByRole("link", { name: "Start the first lesson, free" })).toHaveAttribute("href", "/learn/m01-l1");
  await expect(course.getByRole("link", { name: "See every lesson" })).toHaveAttribute("href", "/pricing");

  await signIn(page, newEmail(), "/progress");
  await page.goto("/");
  await expect(main(page).getByRole("link", { name: "Take the initial test" })).toHaveCount(0);
  await expect(course.getByRole("link", { name: "Go to the course" })).toHaveAttribute("href", "/learn");
  await checkAccessibility(page, "landing, signed in");
  await main(page).getByRole("link", { name: "Open today’s plan" }).first().click();
  await expect(page).toHaveURL("/today");
});

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test("the page has no accessibility violations", async ({ page }) => {
    await page.goto("/pricing");
    await page.getByText("What happens to my data?").click();
    await checkAccessibility(page, "pricing, 1280 px");
  });
});

test.describe("far from Toronto", () => {
  test.use({ timezoneId: "Asia/Kolkata" });

  test("premium ends on the day that staff chose, on every page that names it", async ({ page }) => {
    const email = await learner(page);
    const year = new Date().getFullYear() + 1;
    // The last second of 5 March in Toronto, which is the 6th for this learner.
    givePremium(email, `${year}-03-06T04:59:59Z`);
    for (const [path, times] of [["/pricing", 2], ["/account", 1]] as const) {
      await page.goto(path);
      await expect(main(page).locator("time").filter({ hasText: `March 5, ${year}` }), path).toHaveCount(times);
      await expect(main(page), path).not.toContainText(`March 6, ${year}`);
    }
  });
});
