import { expect, test, type Browser, type Page } from "@playwright/test";
import content from "../content/tcf-canada.json" with { type: "json" };
import { checkAccessibility } from "./helpers/accessibility";
import { collectBodies, probe } from "./helpers/bodies";
import { goToPart, ideas, startCheck } from "./helpers/check";
import { skipSpeaking } from "./helpers/database";
import { newEmail, signIn } from "./helpers/sign-in";

const task = content.writing[0].tasks[0];
const box = (page: Page) => page.getByRole("textbox", { name: "Your text" });
const finish = (page: Page) => page.getByRole("button", { name: "Finish writing" });
const main = (page: Page) => page.getByRole("main");
const tips = (page: Page) => page.getByRole("region", { name: "Tips, not a score" }).getByRole("listitem");
const feedback = (page: Page) => page.getByRole("heading", { name: "Your text" });
const saved = (page: Page) => page.waitForResponse((response) => response.url().endsWith("/draft") && response.status() === 200);
/** The names of what the browser has stored of a text. */
const kept = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((name) => name.includes(":draft:")));
/** The main text, with the spaces of French punctuation as they are in the content. */
const shown = async (page: Page) => (await main(page).innerText()).replaceAll("\u00a0", " ");

async function openWriting(page: Page, email = newEmail()) {
  await startCheck(page, email);
  await goToPart(page, "writing");
  await expect(box(page)).toBeEditable();
}
/** The question which text to keep, when another device changed it too. */
const choice = (page: Page) => page.getByRole("region", { name: "This message was also changed on another device" });
const choose = (page: Page, name: "Keep the text on this screen" | "Use the other text") => page.getByRole("button", { name }).click();
/** What the browser tells a page that the learner comes back to. */
const lookAgain = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
/** A laptop with the page left open, and a phone on which the text was changed since. */
async function idleLaptop(laptop: Page, browser: Browser) {
  const email = newEmail();
  await openWriting(laptop, email);
  await write(laptop, "Salut de l'ordinateur");
  const context = await browser.newContext();
  const phone = await context.newPage();
  await signIn(phone, email, "/start/writing");
  await expect(box(phone)).toHaveValue("Salut de l'ordinateur");
  await write(phone, "Salut du téléphone");
  await write(phone, "Salut du téléphone, fini");
  return phone;
}
async function write(page: Page, text: string) {
  const done = saved(page);
  await box(page).fill(text);
  // Read here, because a page that is left or loaded again drops it.
  await (await done).text();
}

test.use({ viewport: { width: 390, height: 844 } });

test("the task is shown in French, and the browser's spelling help is off", async ({ page }) => {
  await openWriting(page);
  await expect(main(page).locator("p[lang=fr]")).toHaveText(/^Vous venez d'emménager/);
  expect(await shown(page)).toContain(task.prompt);
  for (const [name, value] of [["lang", "fr"], ["spellcheck", "false"], ["autocorrect", "off"], ["autocomplete", "off"], ["maxlength", "9000"]]) {
    await expect(box(page)).toHaveAttribute(name, value);
  }
  // Anything smaller makes a phone zoom in.
  expect(await box(page).evaluate((element) => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
});

test("the word counter follows the text", async ({ page }) => {
  await openWriting(page);
  const counter = page.getByTestId("words");
  await expect(counter).toHaveText("0 words");
  await box(page).pressSequentially("Salut");
  await expect(counter).toHaveText("1 word");
  await box(page).pressSequentially(" Nora ! J'ai déménagé.");
  await expect(counter).toHaveText("4 words");
  await box(page).fill("");
  await expect(counter).toHaveText("0 words");
});

test("the clock starts with the first key and never ends the part", async ({ page }) => {
  await page.clock.install();
  await openWriting(page);
  const timer = page.getByRole("timer");
  await expect(timer).toHaveCount(0);
  await box(page).pressSequentially("S");
  await expect(timer).toHaveText(/[78]:\d\d$/);
  await page.clock.runFor(8 * 60 * 1000);
  const up = page.getByText("8 minutes are up. Take the time you need to finish.");
  await expect(up).toBeVisible();
  await expect(timer).toHaveCount(0);
  await write(page, "Salut");
  await page.reload();
  await expect(up).toBeVisible();
  await expect(box(page)).toHaveValue("Salut");
  await finish(page).click();
  await expect(feedback(page)).toBeVisible();
});

test("a reload keeps the text, online and offline", async ({ page }) => {
  await openWriting(page);
  await write(page, "Salut Nora,\n\nÇa va ?");
  await page.reload();
  await expect(box(page)).toHaveValue("Salut Nora,\n\nÇa va ?");
  // The server can't be reached to save, but the page itself still loads.
  await page.route("**/api/checks/**", (route) => route.abort());
  await box(page).fill("Salut Nora,\n\nÇa va bien ?");
  await expect(main(page)).toContainText("No connection right now. Your text is safe on this device");
  await page.reload();
  await expect(box(page)).toHaveValue("Salut Nora,\n\nÇa va bien ?");
  const done = saved(page);
  await page.unroute("**/api/checks/**");
  await done;
});

test("text typed on one device is there on another", async ({ page, browser }) => {
  const email = newEmail();
  await openWriting(page, email);
  await box(page).fill("Salut Nora");
  // Leaving right after the last key sends it too.
  const done = saved(page);
  await page.getByRole("link", { name: "Your progress" }).click();
  await done;
  const second = await browser.newContext();
  const phone = await second.newPage();
  await signIn(phone, email, "/start");
  await expect(main(phone).getByRole("listitem").nth(2)).toContainText("In progress");
  await phone.getByRole("link", { name: "Carry on with writing" }).click();
  await expect(box(phone)).toHaveValue("Salut Nora");
  await write(phone, "Salut Nora, du téléphone");

  // Back on the first one, whose own copy is older now.
  await page.goto("/start/writing");
  await expect(box(page)).toHaveValue("Salut Nora, du téléphone");
  expect(await kept(page)).toHaveLength(1);
  await finish(phone).click();
  await expect(feedback(phone)).toBeVisible();
  // It moves on by itself, as nothing can be written any more.
  await box(page).fill("Trop tard");
  await expect(feedback(page)).toBeVisible();
  expect(await shown(page)).toContain("Salut Nora, du téléphone");
  await expect(page.getByText("Trop tard")).toHaveCount(0);
  await expect.poll(() => kept(page)).toEqual([]);
  await second.close();
});

test("finishing without typing submits the text on the screen, which came from another device", async ({ page, browser }) => {
  const email = newEmail();
  await openWriting(page, email);
  await write(page, "Salut de l'ordinateur");
  const second = await browser.newContext();
  const phone = await second.newPage();
  await signIn(phone, email, "/start/writing");
  await expect(box(phone)).toHaveValue("Salut de l'ordinateur");
  await write(phone, "Salut du téléphone");
  await second.close();

  await page.reload();
  await expect(box(page)).toHaveValue("Salut du téléphone");
  await finish(page).click();
  await expect(feedback(page)).toBeVisible();
  expect(await shown(page)).toContain("Salut du téléphone");
  await expect(page.getByText("de l'ordinateur")).toHaveCount(0);
});

for (const { button, kept, lost } of [
  { button: "Keep the text on this screen", kept: "Salut de l'ordinateur ! ?", lost: "Salut du téléphone, fini" },
  { button: "Use the other text", kept: "Salut du téléphone, fini", lost: "Salut de l'ordinateur ! ?" },
] as const) {
  test(`typing on a laptop left open never replaces the phone's text by itself: ${button}`, async ({ page, browser }) => {
    const phone = await idleLaptop(page, browser);
    await box(page).press("End");
    await box(page).pressSequentially(" !");
    await expect(choice(page)).toContainText("Salut du téléphone, fini");
    await expect(main(page).getByRole("alert")).toContainText("This message was also changed on another device");
    // The learner goes on typing: the cursor stays, and nothing is sent.
    await expect(box(page)).toBeFocused();
    await box(page).pressSequentially(" ?");
    await expect(box(page)).toHaveValue("Salut de l'ordinateur ! ?");
    await page.waitForTimeout(1_500);
    await phone.reload();
    await expect(box(phone)).toHaveValue("Salut du téléphone, fini");
    // The question is still there after a reload, with the words typed since.
    await page.reload();
    await expect(choice(page)).toContainText("Salut du téléphone, fini");
    await expect(box(page)).toHaveValue("Salut de l'ordinateur ! ?");
    await finish(page).click();
    await expect(page.getByRole("heading", { name: "This message was also changed on another device" })).toBeFocused();

    const done = saved(page);
    await choose(page, button);
    await expect(choice(page)).toHaveCount(0);
    await expect(box(page)).toBeFocused();
    await expect(box(page)).toHaveValue(kept);
    await done;
    await lookAgain(phone);
    await expect(box(phone)).toHaveValue(kept);
    await finish(page).click();
    await expect(feedback(page)).toBeVisible();
    expect(await shown(page)).toContain(kept);
    expect(await shown(page)).not.toContain(lost);
    await phone.context().close();
  });
}

test("finishing on a laptop left open asks first, when the phone has a newer text", async ({ page, browser }) => {
  const phone = await idleLaptop(page, browser);
  await finish(page).click();
  await expect(page.getByRole("heading", { name: "This message was also changed on another device" })).toBeFocused();
  await expect(choice(page)).toContainText("Salut du téléphone, fini");
  await expect(box(page)).toHaveValue("Salut de l'ordinateur");
  await expect(box(page)).toBeEditable();
  await choose(page, "Use the other text");
  await finish(page).click();
  await expect(feedback(page)).toBeVisible();
  expect(await shown(page)).toContain("Salut du téléphone, fini");
  await phone.context().close();
});

test("a page that is looked at again shows the newer text from the phone", async ({ page, browser }) => {
  const phone = await idleLaptop(page, browser);
  await lookAgain(page);
  await expect(box(page)).toHaveValue("Salut du téléphone, fini");
  await box(page).press("End");
  await write(page, "Salut du téléphone, fini ici");
  await expect(choice(page)).toHaveCount(0);
  await phone.context().close();
});

test("words typed offline are still there after a reload, when the phone made more changes", async ({ page, browser }) => {
  const email = newEmail();
  await openWriting(page, email);
  await write(page, "Salut");
  await page.route("**/api/checks/**", (route) => route.abort());
  await box(page).fill("Salut, écrit hors ligne");
  await expect(main(page)).toContainText("No connection right now");
  const context = await browser.newContext();
  const phone = await context.newPage();
  await signIn(phone, email, "/start/writing");
  for (const text of ["Salut du", "Salut du téléphone", "Salut du téléphone, fini"]) await write(phone, text);
  await page.unroute("**/api/checks/**");
  await page.reload();
  await expect(box(page)).toHaveValue("Salut, écrit hors ligne");
  await expect(choice(page)).toContainText("Salut du téléphone, fini");
  await context.close();
});

test("a text submitted elsewhere leaves no copy on this device", async ({ page }) => {
  await openWriting(page);
  await write(page, "Salut Nora");
  const id = (await kept(page))[0].split(":").at(-1);
  const response = await page.request.post(`/api/checks/${id}/writing`, { data: { body: "Salut Nora, de loin" } });
  expect(response.status()).toBe(204);
  await page.goto("/start/writing");
  expect(await shown(page)).toContain("Salut Nora, de loin");
  await expect.poll(() => kept(page)).toEqual([]);
});

test("a text of an earlier test is removed from the device when writing or its feedback opens", async ({ page }) => {
  await openWriting(page);
  await write(page, "Salut Nora");
  const [name] = await kept(page);
  const plant = () =>
    page.evaluate((name) => {
      const old = JSON.stringify({ text: "Ancien", rev: 1, seen: { text: "", rev: 0 }, startedAt: 0 });
      localStorage.setItem(name.replace(/[^:]*$/, "an-earlier-test"), old);
      localStorage.setItem("route-sept:somebody-else:draft:an-earlier-test", old);
    }, name);
  await plant();
  await page.reload();
  await expect(box(page)).toHaveValue("Salut Nora");
  const others = "route-sept:somebody-else:draft:an-earlier-test";
  await expect.poll(async () => (await kept(page)).toSorted()).toEqual([name, others].toSorted());
  await finish(page).click();
  await expect(feedback(page)).toBeVisible();
  await plant();
  await page.reload();
  await expect.poll(() => kept(page)).toEqual([others]);
});

test("the browser's back and forward buttons don't bring back an older text", async ({ page }) => {
  await openWriting(page);
  await page.goto("/start");
  await page.getByRole("link", { name: "Go on to writing" }).click();
  await write(page, "Salut Nora");
  await page.goBack();
  await expect(page).toHaveURL("/start");
  await page.goForward();
  await expect(box(page)).toHaveValue("Salut Nora");
});

test("finishing offline says the text is safe, and works once back online", async ({ page, context }) => {
  await openWriting(page);
  await context.setOffline(true);
  await box(page).fill("Salut Nora");
  await finish(page).click();
  const alert = main(page).getByRole("alert");
  // The server may have it all the same, when only its answer was lost.
  await expect(alert).toContainText("We couldn’t confirm that this part is finished");
  await expect(alert).toContainText("Your text is safe on this device");
  await expect(alert).toContainText("Press the button again");
  await expect(box(page)).toHaveValue("Salut Nora");
  await expect(box(page)).toBeEditable();
  await context.setOffline(false);
  await finish(page).click();
  await expect(feedback(page)).toBeFocused();
  expect(await shown(page)).toContain("Salut Nora");
  expect(await kept(page)).toEqual([]);
});

test("signed out, or with another account signed in, the text stays on the device for its learner", async ({ page }) => {
  const email = newEmail();
  await openWriting(page, email);
  const cookies = await page.context().cookies();
  await page.context().clearCookies();
  await box(page).fill("Salut Nora");
  await finish(page).click();
  const alert = main(page).getByRole("alert");
  await expect(alert).toContainText("You are signed out. Your text is safe on this device.");
  await expect(alert.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/sign-in?next=%2Fstart%2Fwriting");

  const other = await page.context().newPage();
  await signIn(other, newEmail(), "/start");
  await finish(page).click();
  await expect(alert).toContainText("Another account is signed in now. Your text is safe on this device");
  await expect(alert.getByRole("link", { name: "Continue with the account that is signed in" })).toHaveAttribute("href", "/start/writing");
  await other.goto("/start/writing");
  await expect(other).toHaveURL("/start");

  await page.context().clearCookies();
  await page.context().addCookies(cookies);
  await page.goto("/start/writing");
  await expect(box(page)).toHaveValue("Salut Nora");
});

test("finishing with nothing written asks once more, and then says so", async ({ page }) => {
  await openWriting(page);
  await finish(page).click();
  const question = page.getByRole("dialog", { name: "Finish without a text?" });
  await question.getByRole("button", { name: "Go on writing" }).click();
  await expect(question).toHaveCount(0);
  await box(page).fill("  \n");
  await finish(page).click();
  await question.getByRole("button", { name: "Finish all the same" }).click();
  await expect(feedback(page)).toBeVisible();
  await expect(main(page)).toContainText("You finished without writing anything.");
  await expect(tips(page)).toHaveText(["0 words. The task asks for 60 to 120."]);
});

test("the model answer is in no response or page before \"Finish writing\"", async ({ page }) => {
  const received = collectBodies(page);
  const secrets = task.modelAnswer.split("\n").filter(Boolean).map(probe);
  await openWriting(page);
  await write(page, "Salut");
  await page.reload();
  await expect(box(page)).toHaveValue("Salut");
  const bodies = await received();
  expect(bodies.map(({ request }) => request)).toContain("GET /start/writing");
  const scripts = await page.evaluate(() => [...document.scripts].map(({ src }) => src).filter(Boolean));
  expect(scripts.length).toBeGreaterThan(0);
  for (const src of scripts) bodies.push({ request: src, text: await (await page.request.get(src)).text() });
  for (const { request, text } of bodies) {
    for (const secret of [...secrets, ...task.mustCover, ...ideas, "modelAnswer", "mustCover"]) expect(text, request).not.toContain(secret);
  }

  // The same search does find it once it may be seen. The points to cover stay on the server.
  await finish(page).click();
  await expect(feedback(page)).toBeVisible();
  const after = await received();
  for (const secret of secrets) {
    expect(after.at(-1)!.text).toContain(secret);
    expect(after.slice(0, -1).some(({ text }) => text.includes(secret))).toBe(true);
  }
  for (const { request, text } of after) for (const point of [...task.mustCover, ...ideas]) expect(text, request).not.toContain(point);
});

test("a short single block shows the length, paragraph, linking and sign-off tips, and the model answer", async ({ page }) => {
  await openWriting(page);
  await box(page).fill("Salut Nora ! J'ai un nouvel appartement et je suis content.");
  await finish(page).click();
  await expect(tips(page)).toHaveText([
    "10 words. The task asks for 60 to 120.",
    "All in one block. Try separating your ideas.",
    /^We found only simple linking words\. Try «.en plus.», «.donc.» or «.par contre.»\.$/,
    /^We didn’t find a sign-off, such as «.À bientôt.»\.$/,
  ]);
  await expect(main(page)).toContainText("Not scored");
  await expect(main(page)).toContainText("They look at the shape of your text and a few common slips, not the quality of your French");
  expect(await shown(page)).toContain(task.modelAnswer);
  expect(await shown(page)).not.toMatch(/NCLC|correct|well done|you forgot/i);
  await expect(page.getByRole("link", { name: "Go on to speaking" })).toHaveAttribute("href", "/start/speaking");
});

test('the model answer itself gets "Nothing to flag in these checks"', async ({ page }) => {
  await openWriting(page);
  await box(page).fill(task.modelAnswer);
  await finish(page).click();
  await expect(page.getByRole("heading", { name: "Nothing to flag in these checks" })).toBeVisible();
  await expect(tips(page)).toHaveCount(0);
});

test("the text can't be changed afterwards", async ({ page }) => {
  const email = newEmail();
  await openWriting(page, email);
  await box(page).fill("Salut Nora");
  await finish(page).click();
  await expect(feedback(page)).toBeVisible();
  await expect(box(page)).toHaveCount(0);
  await page.goto("/start");
  await expect(main(page).getByRole("listitem").nth(2)).toContainText("Done");
  await page.goto("/start/writing");
  await expect(feedback(page)).toBeVisible();
  await expect(box(page)).toHaveCount(0);

  // The feedback stays once the whole test is finished.
  skipSpeaking(email);
  await page.goto("/start/writing");
  expect(await shown(page)).toContain("Salut Nora");
  await expect(page.getByRole("link", { name: "Go on to speaking" })).toHaveCount(0);
  await main(page).getByRole("link", { name: "Back to the initial test" }).click();
  await expect(page).toHaveURL("/start");
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("no accessibility violations before and after", async ({ page }) => {
      test.slow();
      await openWriting(page);
      await checkAccessibility(page, "empty page");
      await finish(page).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await checkAccessibility(page, "question before finishing");
      await page.keyboard.press("Escape");
      await page.route("**/api/checks/**", (route) => route.abort());
      await box(page).fill("Salut Nora ! " + "Bien ".repeat(6));
      await finish(page).click();
      await expect(main(page).getByRole("alert")).toContainText("safe on this device");
      await checkAccessibility(page, "text not sent");
      await page.unroute("**/api/checks/**");
      await finish(page).click();
      await expect(feedback(page)).toBeVisible();
      await checkAccessibility(page, "feedback");
    });

    test("the question which text to keep is accessible", async ({ page, browser }) => {
      test.slow();
      const phone = await idleLaptop(page, browser);
      await write(phone, "Salut Nora !\n\n" + "J'ai un nouvel appartement. ".repeat(8));
      await finish(page).click();
      await expect(choice(page)).toBeVisible();
      await checkAccessibility(page, "two texts");
      const buttons = choice(page).getByRole("button");
      await expect(buttons).toHaveText(["Keep the text on this screen", "Use the other text"]);
      for (const button of await buttons.all()) {
        const { width, height } = (await button.boundingBox())!;
        expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
      }
      await expect(choice(page).locator("[lang=fr]")).toContainText("nouvel appartement");
      // From the message on, the two buttons come next.
      await page.keyboard.press("Tab");
      await expect(buttons.first()).toBeFocused();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await expect(box(page)).toHaveValue(/nouvel appartement/);
      await phone.context().close();
    });
  });
}
