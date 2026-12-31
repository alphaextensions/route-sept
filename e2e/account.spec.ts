import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { localDay } from "@/components/course/api";
import { addDays } from "@/lib/course/review";
import { formatDay } from "@/lib/format-date";
import { SITE_TIME_ZONE } from "@/lib/site-time";
import { checkAccessibility } from "./helpers/accessibility";
import { button } from "./helpers/course";
import { addPhrases, givePremium, hasAccount, reviewOf } from "./helpers/database";
import { finishByApi } from "./helpers/listening";
import { newEmail, signIn } from "./helpers/sign-in";

const main = (page: Page) => page.getByRole("main");
const inDays = (days: number) => addDays(localDay(), days);
const nav = (page: Page) => page.getByRole("navigation", { name: "Your pages" });
const phrase = (fr: string) => [{ fr, en: "A phrase", due: localDay() }];

/** Signed out, only the way to saved results shows. */
async function expectSignedOutLinks(page: Page) {
  await expect(nav(page).getByRole("link")).toHaveCount(1);
  await expect(nav(page).getByRole("link", { name: "Your progress" })).toBeVisible();
}

async function learner(page: Page, path = "/account") {
  const email = newEmail();
  await signIn(page, email, path);
  return email;
}

test.use({ viewport: { width: 390, height: 844 } });

test.describe("settings", () => {
  test("an exam date and daily minutes are kept, and the daily page plans with them", async ({ page }) => {
    await learner(page);
    await checkAccessibility(page, "account");
    await page.getByLabel("Exam date").fill(inDays(70));
    await page.getByRole("radio", { name: "15 min" }).check();
    await button(page, "Save").click();
    await expect(main(page).getByRole("status")).toContainText("Saved.");
    await expect(page.getByLabel("Exam date")).toHaveValue(inDays(70));
    await expect(page.getByRole("radio", { name: "15 min" })).toBeChecked();
    await page.reload();
    await expect(page.getByLabel("Exam date")).toHaveValue(inDays(70));
    await expect(page.getByRole("radio", { name: "15 min" })).toBeChecked();

    await nav(page).getByRole("link", { name: "Today" }).click();
    const exam = page.getByRole("region", { name: "Your exam" });
    await expect(exam).toContainText("Your exam is in 70 days.");
    await expect(exam).toContainText(`Exam day: ${formatDay(inDays(70), "UTC")}.`);

    // It can be taken away again.
    await exam.getByRole("link").click();
    await page.getByLabel("Exam date").fill("");
    await button(page, "Save").click();
    await expect(main(page).getByRole("status")).toContainText("Saved.");
    await page.goto("/today");
    await expect(exam).toContainText("Add your exam date");
  });

  test("saving keeps the focus on the button and is announced, each time", async ({ page }) => {
    await learner(page);
    const status = main(page).getByRole("status");
    // A screen reader hears what is put into a place that was already there.
    await status.evaluate((element) => element.setAttribute("data-same", ""));
    await page.getByLabel("Exam date").fill(inDays(70));
    for (const minutes of ["15 min", "30 min"]) {
      await page.getByRole("radio", { name: minutes }).check();
      await button(page, "Save").focus();
      await page.keyboard.press("Enter");
      await expect(status).toHaveText("");
      await expect(status).toContainText("Saved.");
      await expect(status).toHaveAttribute("data-same", "");
      await expect(button(page, "Save")).toBeFocused();
      await expect(page.getByRole("radio", { name: minutes })).toBeChecked();
    }
  });

  test("saving with Enter in a field leaves the focus in it", async ({ page }) => {
    await learner(page);
    const status = main(page).getByRole("status");
    const date = page.getByLabel("Exam date");
    await date.fill(inDays(70));
    await date.press("Enter");
    await expect(status).toContainText("Saved.");
    await expect(date).toBeFocused();
    await expect(date).toHaveValue(inDays(70));
    const minutes = page.getByRole("radio", { name: "45 min" });
    await minutes.check();
    await minutes.press("Enter");
    await expect(status).toHaveText("");
    await expect(status).toContainText("Saved.");
    await expect(minutes).toBeFocused();
    await expect(minutes).toBeChecked();
    await expect(date).toHaveValue(inDays(70));
  });

  test("a day that has passed is refused kindly, and nothing typed is lost", async ({ page }) => {
    await learner(page);
    await page.getByLabel("Exam date").fill(inDays(-1));
    await page.getByRole("radio", { name: "45 min" }).check();
    await button(page, "Save").click();
    await expect(main(page).getByRole("alert")).toHaveText("This day has already passed. Choose your next exam date, or leave it empty.");
    await expect(page.getByLabel("Exam date")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Exam date")).toBeFocused();
    await expect(page.getByLabel("Exam date")).toHaveValue(inDays(-1));
    await expect(page.getByRole("radio", { name: "45 min" })).toBeChecked();
    await checkAccessibility(page, "account, a past date");
    await page.reload();
    await expect(page.getByLabel("Exam date")).toHaveValue("");
  });

  test("it shows the address, and the access with its last day", async ({ page }) => {
    const email = await learner(page);
    await expect(main(page)).toContainText(email);
    const access = page.getByRole("region", { name: "Your access" });
    await expect(access).toContainText("You have free access");
    await expect(access.getByRole("link", { name: "See what premium adds" })).toHaveAttribute("href", "/pricing");
    givePremium(email);
    await page.reload();
    await expect(access).toContainText("You have premium until");
    await expect(access.locator("time")).toHaveText(new RegExp(`${formatDay(new Date().toISOString(), SITE_TIME_ZONE).slice(0, -4)}${Number(formatDay(new Date().toISOString(), SITE_TIME_ZONE).slice(-4)) + 1}$`));
    await button(page, "Sign out on this device").click();
    await expect(page).toHaveURL("/sign-in");
    await expectSignedOutLinks(page);
  });
});

test("the download is a file with the learner's own rows only", async ({ page, browser }) => {
  const other = await (await browser.newContext()).newPage();
  const otherEmail = await learner(other);
  addPhrases(otherEmail, phrase("La phrase d'un autre"));
  const email = await learner(page);
  addPhrases(email, phrase("Ma phrase à moi"));
  const { result } = await finishByApi(page, Array(12).fill("right"));

  const waiting = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download my data" }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toMatch(/^route-sept-\d{4}-\d\d-\d\d\.json$/);
  const text = readFileSync(await download.path(), "utf8");
  const { account, data } = JSON.parse(text);
  expect(account.email).toBe(email);
  expect(data.review_cards.map(({ fr }: { fr: string }) => fr)).toEqual(["Ma phrase à moi"]);
  expect(data.attempts.map(({ id }: { id: string }) => id)).toEqual([result.id]);
  expect(data.attempts[0].responses).toHaveLength(12);
  expect(text).not.toContain(otherEmail);
  expect(text).not.toContain("La phrase d'un autre");
  await other.context().close();

  await page.context().clearCookies();
  await page.goto("/api/account/export");
  await expect(page).toHaveURL("/sign-in?next=%2Faccount");
});

test("deleting an account asks twice, removes the learner everywhere, and nobody else", async ({ page, browser }) => {
  const other = await (await browser.newContext()).newPage();
  const otherEmail = await learner(other);
  addPhrases(otherEmail, phrase("La phrase d'un autre"));
  const email = await learner(page);
  addPhrases(email, phrase("Ma phrase à moi"));
  const phone = await browser.newContext({ storageState: await page.context().storageState() });
  await page.evaluate(() => localStorage.setItem("unrelated", "stays"));
  const stored = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("route-sept:")));
  const id = await page.locator("input[name=learner]").first().inputValue();
  await page.evaluate((id) => localStorage.setItem(`route-sept:${id}:lesson:m01-l1`, "{}"), id);

  await button(page, "Delete my account").click();
  await expect(page.getByRole("heading", { name: "Delete your account for good?" })).toBeFocused();
  await checkAccessibility(page, "account, deleting");
  await button(page, "Keep my account").click();
  await expect(button(page, "Delete my account")).toBeFocused();

  await button(page, "Delete my account").click();
  await button(page, "Delete everything").click();
  await expect(main(page).getByRole("alert")).toHaveText("Type the word delete to go on. Nothing has been deleted.");
  const word = page.getByLabel("To confirm, type the word delete");
  await expect(word).toBeFocused();
  await word.fill("yes");
  await button(page, "Delete everything").click();
  await expect(main(page).getByRole("alert")).toBeVisible();
  expect(hasAccount(email)).toBe(true);
  expect(await stored()).toHaveLength(1);

  await word.fill("Delete");
  await button(page, "Delete everything").click();
  await expect(page).toHaveURL("/account/deleted");
  await expect(page.getByRole("heading", { name: "Your account is deleted" })).toBeFocused();
  // The title comes a moment after the page.
  await expect(page).toHaveTitle("Account deleted · Route Sept");
  await checkAccessibility(page, "account deleted");
  expect(hasAccount(email)).toBe(false);
  expect(await stored()).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("unrelated"))).toBe("stays");
  expect((await page.context().cookies()).filter(({ name, value }) => /auth-token/.test(name) && value)).toEqual([]);
  await expectSignedOutLinks(page);
  await page.goto("/today");
  await expect(page).toHaveURL("/sign-in?next=%2Ftoday");

  // Signed out on the other device too, which still holds its cookie.
  const there = await phone.newPage();
  await there.goto("/today");
  await expect(there).toHaveURL("/sign-in?next=%2Ftoday");
  await phone.close();

  await other.reload();
  await expect(main(other)).toContainText(otherEmail);
  expect(reviewOf(otherEmail)).toEqual({ "La phrase d'un autre": localDay() });
  await other.context().close();
});

test("the page after a deletion, opened by itself, deletes nothing and claims nothing", async ({ page }) => {
  const email = await learner(page);
  const id = await page.locator("input[name=learner]").first().inputValue();
  await page.evaluate((id) => {
    localStorage.setItem(`route-sept:${id}:lesson:m01-l1`, "{}");
    // As a deletion that failed would leave it.
    sessionStorage.setItem("route-sept:leaving", id);
  }, id);
  await page.goto("/account/deleted");
  await expect(page).toHaveURL("/account");
  await expect(main(page)).toContainText(email);
  expect(await page.evaluate((id) => localStorage.getItem(`route-sept:${id}:lesson:m01-l1`), id)).toBe("{}");
});

test.describe("navigation", () => {
  const pages = [["Today", "/today"], ["Course", "/learn"], ["Review", "/review"], ["Your progress", "/progress"], ["Account", "/account"]] as const;

  for (const width of [390, 1280]) {
    test(`every page of the learner is one press away at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await learner(page, "/progress");
      for (const [name, address] of pages) {
        const link = nav(page).getByRole("link", { name, exact: true });
        const { height, y } = (await link.boundingBox())!;
        expect(height).toBeGreaterThanOrEqual(44);
        // At the bottom on a phone, in the header on a wide screen.
        expect(y > 700).toBe(width === 390);
        await link.click();
        await expect(page).toHaveURL(address);
        await expect(nav(page).locator("[aria-current]")).toHaveCount(1);
        await expect(link).toHaveAttribute("aria-current", "page");
      }
      await page.goto("/learn/m01-l1");
      await expect(nav(page).getByRole("link", { name: "Course" })).toHaveAttribute("aria-current", "true");
      // On the front page too, where it takes the place of the page's own links.
      await page.goto("/");
      await expect(nav(page).getByRole("link")).toHaveCount(5);
      await expect(nav(page).locator("[aria-current]")).toHaveCount(0);
      await checkAccessibility(page, "the front page, signed in");
    });
  }

  test("a visitor sees only the way to saved results", async ({ page }) => {
    await page.goto("/");
    await expectSignedOutLinks(page);
  });

  test("the bar never covers the end of a page, and is gone during a test", async ({ page }) => {
    await learner(page);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const footer = (await page.getByRole("contentinfo").boundingBox())!;
    const bar = (await nav(page).boundingBox())!;
    expect(footer.y + footer.height).toBeLessThanOrEqual(bar.y + 1);
    await page.goto("/practice/listening");
    await expect(nav(page)).toBeVisible();
    await button(page, "Start the test").click();
    await expect(page.getByRole("heading", { name: "Question 1 of 12" })).toBeVisible();
    await expect(nav(page)).toBeHidden();
  });
});

for (const width of [320, 390, 1280]) {
  test(`the learner's pages fit ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const email = await learner(page, "/today");
    addPhrases(email, phrase("Même si je comprends cet argument, je ne suis pas tout à fait convaincu."));
    for (const path of ["/today", "/review", "/account", "/progress"]) {
      await page.goto(path);
      await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Independent. Not affiliated")).toBeVisible();
      const wider = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(wider, path).toBe(0);
    }
  });
}

test("the learner's menu: every name in one piece at 320 px, and the current place shows without our colours", async ({ page }) => {
  await learner(page);
  await page.setViewportSize({ width: 320, height: 640 });
  const names = nav(page).locator(".site-nav-label:visible");
  await expect(names).toHaveCount(5);
  expect(await names.evaluateAll((all) => all.map((name) => {
    const range = document.createRange();
    range.selectNodeContents(name);
    return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
  }))).toEqual([1, 1, 1, 1, 1]);
  await page.emulateMedia({ forcedColors: "active" });
  const line = (name: string) => nav(page).getByRole("link", { name }).evaluate((element) => getComputedStyle(element).textDecorationLine);
  expect(await line("Account")).toBe("underline");
  expect(await line("Today")).toBe("none");
});
