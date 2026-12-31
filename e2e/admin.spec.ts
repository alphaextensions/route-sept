import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page, type Request } from "@playwright/test";
import { isMarked } from "@/content/course/steps";
import { formatDay } from "@/lib/format-date";
import { checkAccessibility } from "./helpers/accessibility";
import { collectBodies } from "./helpers/bodies";
import { button, lessonFile } from "./helpers/course";
import {
  askLongAgo, givePremium, hasPremium, idOf, openReportsBy, reportStep, requestOf, setStaff, writeText,
} from "./helpers/database";
import { newEmail, signIn } from "./helpers/sign-in";

const PREMIUM = "m02-l1";
const LESSON = "m01-l1";
const main = (page: Page) => page.getByRole("main");
const nav = (page: Page) => page.getByRole("navigation", { name: "Staff pages" });
/** What an action says when it is done. */
const told = (page: Page, text: string) => expect(page.getByText(text)).toBeFocused();
const form = (page: Page, name: string) => page.getByRole("group", { name, exact: true });

test.use({ viewport: { width: 390, height: 844 } });

/** Signs in on this page, which becomes staff. */
async function staff(page: Page, path = "/admin"): Promise<string> {
  const email = newEmail();
  await signIn(page, email, "/account");
  setStaff(email);
  await page.goto(path);
  return email;
}
/** A learner on a device of their own. */
async function learner(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  const email = newEmail();
  await signIn(page, email, "/account");
  return { page, email, id: idOf(email) };
}

test("a learner and a signed-out visitor find no staff page", async ({ page, browser }) => {
  const other = await learner(browser);
  const paths = [
    "/admin", "/admin/learners", "/admin/learners?access=premium", `/admin/learners/${other.id}`, "/admin/requests", "/admin/reports", "/admin/content",
    `/admin/content/${PREMIUM}`, "/admin/audit",
  ];
  for (const visitor of [page, other.page]) {
    for (const path of paths) {
      expect([path, (await visitor.goto(path))?.status()]).toEqual([path, 404]);
      await expect(visitor).toHaveURL(path);
      await expect(main(visitor).getByRole("heading", { level: 1 })).toHaveText("We couldn’t find that page");
      await expect(visitor).toHaveTitle("Page not found · Route Sept");
      await expect(nav(visitor)).toHaveCount(0);
      // As the browser asks for a page when it goes there from another one. Next.js answers that with 200 and "not found" inside.
      const part = await visitor.request.get(path, { headers: { RSC: "1" } });
      const text = (await part.text()) + (await visitor.content());
      expect(text).toContain("We couldn’t find that page");
      for (const word of ["Staff pages", "Staff · ", "Waiting for you", lessonFile(PREMIUM).phrases[0].en, "@example.test"]) {
        expect(text, `${path} says ${word}`).not.toContain(word);
      }
    }
  }
  await other.page.goto("/account");
  await expect(main(other.page)).toContainText(other.email);
  await expect(other.page.getByRole("link", { name: "Admin" })).toHaveCount(0);
});

test("each staff action refuses a direct call from anyone else, and from someone who isn't staff any more", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const email = await staff(page);
  const [free, premium, asks] = [await learner(browser), await learner(browser), await learner(browser)];
  givePremium(premium.email);
  askLongAgo(asks.email, "Please");
  reportStep(free.email, "m01-check", "q1", "Which one?");

  // Each action is pressed in the page and stopped on its way, so that it can be sent by others first.
  const stopped: Request[] = [];
  await page.route("**/admin/**", (route) => {
    const request = route.request();
    if (!request.headers()["next-action"]) return route.continue();
    stopped.push(request);
    return route.abort();
  });
  const unreachable = page.getByText("We couldn’t reach the server.");
  await page.goto(`/admin/learners/${free.id}`);
  await button(page, "Give premium").click();
  await expect(unreachable).toBeVisible();
  await page.goto(`/admin/learners/${premium.id}`);
  await button(page, "End premium").click();
  await page.getByRole("dialog").getByRole("button", { name: "End premium" }).click();
  await expect(unreachable).toBeVisible();
  await page.goto("/admin/requests");
  await form(page, `Answer ${asks.email}`).getByRole("button", { name: "Accept" }).click();
  await expect(unreachable).toBeVisible();
  await page.goto("/admin/reports");
  await form(page, `Resolve the report of ${free.email}`).getByRole("button", { name: "Resolve" }).click();
  await expect(unreachable).toBeVisible();
  await page.goto("/admin/learners");
  await page.getByLabel("Email, or how it begins").fill(free.email);
  await button(page, "Search").click();
  await expect.poll(() => stopped.length).toBe(5);

  const send = (visitor: Page, request: Request) => {
    const { "next-action": action, "content-type": type, "next-router-state-tree": tree } = request.headers();
    return visitor.request.post(request.url(), {
      headers: { "next-action": action, "content-type": type, "next-router-state-tree": tree, origin: "http://localhost:3100", accept: "text/x-component" },
      data: request.postDataBuffer()!,
      maxRedirects: 0,
    });
  };
  const state = () => [hasPremium(free.email), hasPremium(premium.email), requestOf(asks.email)?.waiting, openReportsBy(free.email)];
  expect(state()).toEqual([false, true, true, 1]);
  const signedOut = await (await browser.newContext()).newPage();
  setStaff(email, false);
  for (const visitor of [signedOut, free.page, page]) {
    for (const request of stopped) expect((await send(visitor, request)).status()).toBe(404);
  }
  expect(state()).toEqual([false, true, true, 1]);
  // The same calls do work for staff.
  setStaff(email);
  for (const request of stopped) expect((await send(page, request)).status()).toBeLessThan(400);
  expect(state()).toEqual([true, false, false, 0]);
});

test("a call from another site is refused", async ({ page, browser }) => {
  const other = await learner(browser);
  await staff(page, `/admin/learners/${other.id}`);
  const [request] = await Promise.all([
    page.waitForRequest((request) => !!request.headers()["next-action"]),
    button(page, "Give premium").click(),
  ]);
  await told(page, "Premium given. The whole course is open to this learner now.");
  const second = await learner(browser);
  const response = await page.request.post(request.url(), {
    headers: { "next-action": request.headers()["next-action"], "content-type": request.headers()["content-type"], origin: "https://evil.example" },
    data: Buffer.from(request.postDataBuffer()!.toString("latin1").replaceAll(other.id, second.id), "latin1"),
  });
  expect(response.ok()).toBe(false);
  expect(hasPremium(second.email)).toBe(false);
});

test("staff removed while a page is open find nothing at their next press", async ({ page, browser }) => {
  const other = await learner(browser);
  const email = await staff(page, `/admin/learners/${other.id}`);
  setStaff(email, false);
  await button(page, "Give premium").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We couldn’t find that page");
  expect(hasPremium(other.email)).toBe(false);
});

test("staff see the overview, and reach it from their account", async ({ page }) => {
  await staff(page, "/account");
  await page.getByRole("link", { name: "Admin", exact: true }).click();
  await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("Overview");
  for (const name of ["Learners", "Active in the last 7 days", "With premium now", "Lessons finished in the last 7 days"]) {
    await expect(main(page).getByRole("term").filter({ hasText: new RegExp(`^${name}$`) }).locator("..").getByRole("definition")).toHaveText(/^[\d,]+$/);
  }
  await expect(main(page).getByRole("table")).toBeVisible();
  await expect(nav(page).getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  await checkAccessibility(page, "overview");
});

test("staff find a learner and give premium, which opens the lessons; ending it locks them again", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const other = await learner(browser);
  await staff(page, "/admin/learners");
  const box = page.getByLabel("Email, or how it begins");
  await box.fill(other.email.slice(0, 20).toUpperCase());
  await box.press("Enter");
  await expect(main(page)).toContainText("1 learner whose email begins with");
  // The email is in no address: not of this page, nor of the next.
  await expect(page).toHaveURL("/admin/learners");
  await checkAccessibility(page, "learners, one found");
  await page.getByRole("navigation", { name: "Filter by access" }).getByRole("link", { name: "Premium" }).click();
  await expect(main(page)).toContainText("0 learners with premium whose email begins with");
  await page.getByRole("navigation", { name: "Filter by access" }).getByRole("link", { name: "Free" }).click();
  await page.getByRole("link", { name: other.email }).click();
  await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(other.email);
  await expect(main(page)).toContainText("This learner has never had premium.");
  await checkAccessibility(page, "a learner");

  // A day that has passed is refused, and what was typed stays.
  const day = page.getByLabel("Last day of premium");
  await day.fill("2020-01-01");
  await page.getByLabel("Reason").fill("Paid by transfer");
  await button(page, "Give premium").click();
  await expect(page.getByRole("alert").filter({ hasText: "This day has already passed" })).toBeVisible();
  await expect(day).toBeFocused();
  await expect(page.getByLabel("Reason")).toHaveValue("Paid by transfer");
  const year = new Date().getFullYear() + 1;
  await day.fill(`${year}-11-20`);
  await button(page, "Give premium").dblclick();
  await expect(main(page)).toContainText(`Premium until November 20, ${year}`);
  await expect(main(page)).toContainText("Note: Paid by transfer");
  const record = page.getByRole("region", { name: "What staff did" }).getByRole("listitem");
  await expect(record).toHaveCount(1);
  await other.page.goto(`/learn/${PREMIUM}`);
  await expect(other.page.getByText(`Step 1 of ${lessonFile(PREMIUM).steps.length}`)).toBeVisible();
  // The learner is told the same day, and not the reason.
  await other.page.goto("/account");
  await expect(main(other.page)).toContainText(formatDay(`${year}-11-20`, "UTC"));
  await expect(main(other.page)).not.toContainText("Paid by transfer");

  await button(page, "End premium").click();
  await page.getByRole("dialog").getByRole("button", { name: "Keep premium" }).click();
  expect(hasPremium(other.email)).toBe(true);
  await button(page, "End premium").click();
  await expect(page.getByRole("dialog")).toContainText("End premium now?");
  await checkAccessibility(page, "ending premium");
  await page.getByRole("dialog").getByRole("button", { name: "End premium" }).click();
  await told(page, "Premium ended. The premium lessons are locked for this learner again.");
  await expect(button(page, "End premium")).toHaveCount(0);
  await expect(main(page)).toContainText("ended by staff on");
  await expect(record).toHaveCount(2);
  await other.page.goto(`/learn/${PREMIUM}`);
  await expect(other.page.getByRole("link", { name: "See what premium adds" })).toBeVisible();
});

test("staff accept a request and decline another, and the audit has both", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const [yes, no] = [await learner(browser), await learner(browser)];
  askLongAgo(yes.email, "My exam is in May");
  askLongAgo(no.email, "Please");
  const me = await staff(page, "/admin/requests");
  await expect(main(page)).toContainText("My exam is in May");
  await checkAccessibility(page, "requests");

  await form(page, `Answer ${yes.email}`).getByLabel("Note (optional)").fill("Paid");
  await form(page, `Answer ${yes.email}`).getByRole("button", { name: "Accept" }).click();
  await told(page, "Request accepted. The whole course is open to this learner now.");
  await expect(form(page, `Answer ${yes.email}`)).toHaveCount(0);
  expect(hasPremium(yes.email)).toBe(true);
  await form(page, `Answer ${no.email}`).getByRole("button", { name: "Decline" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Go back" }).click();
  expect(requestOf(no.email)?.waiting).toBe(true);
  await form(page, `Answer ${no.email}`).getByRole("button", { name: "Decline" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Decline" }).click();
  await told(page, "Request declined.");
  expect(hasPremium(no.email)).toBe(false);

  await nav(page).getByRole("link", { name: "Audit" }).click();
  await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("Audit");
  const entry = (email: string) => main(page).getByRole("listitem").filter({ has: page.getByRole("link", { name: email }) });
  await expect(entry(yes.email)).toContainText("Accepted the request for access, until");
  await expect(entry(yes.email)).toContainText("Note: Paid");
  await expect(entry(yes.email)).toContainText(`by ${me}`);
  await expect(entry(no.email)).toContainText("Declined the request for access");
  await checkAccessibility(page, "audit");
});

test("staff resolve a report, after a look at its step", async ({ page, browser }) => {
  const other = await learner(browser);
  const { steps } = lessonFile("m01-check");
  const step = steps[0];
  reportStep(other.email, "m01-check", step.id, "Two answers look right");
  const me = await staff(page, "/admin/reports");
  const report = main(page).getByRole("listitem").filter({ has: form(page, `Resolve the report of ${other.email}`) }).first();
  await expect(report).toContainText("Two answers look right");
  await checkAccessibility(page, "reports");
  await report.getByRole("link", { name: "See this step with its answer" }).click();
  await expect(page).toHaveURL(`/admin/content/m01-check#step-${step.id}`);
  await expect(page.locator(`#step-${step.id}`)).toBeInViewport();
  await expect(page.locator(`#step-${step.id}`)).toContainText("open report");
  await page.goBack();
  await form(page, `Resolve the report of ${other.email}`).getByLabel("Note (optional)").fill("Fixed");
  await form(page, `Resolve the report of ${other.email}`).getByRole("button", { name: "Resolve" }).click();
  await told(page, "Report resolved.");
  await expect(form(page, `Resolve the report of ${other.email}`)).toHaveCount(0);
  expect(openReportsBy(other.email)).toBe(0);
  await page.goto("/admin/audit");
  const entry = main(page).getByRole("listitem").filter({ has: page.getByRole("link", { name: other.email }) });
  await expect(entry).toContainText(`Resolved a report on Checkpoint 1: Start here, step ${step.id}`);
  await expect(entry).toContainText(`by ${me}`);
});

test("the content pages list every lesson and show its answers", async ({ page }) => {
  await staff(page, "/admin/content");
  await expect(main(page).getByRole("listitem")).toHaveCount(60);
  await checkAccessibility(page, "content");
  await main(page).getByRole("link", { name: /^1\.1 / }).click();
  const { steps } = lessonFile(LESSON);
  await expect(main(page).locator("li[id^=step-]")).toHaveCount(steps.length);
  await expect(main(page).getByText("Right answer", { exact: true })).toHaveCount(steps.filter((step) => "options" in step).length);
  await expect(main(page).getByText(/right first time, of|Nobody has answered it yet/)).toHaveCount(steps.filter(isMarked).length);
  await checkAccessibility(page, "a lesson in the content pages");
  expect((await page.goto("/admin/content/m99-l1"))?.status()).toBe(404);
  expect((await page.goto(`/admin/learners/${randomUUID()}`))?.status()).toBe(404);
  expect((await page.goto("/admin/learners/x"))?.status()).toBe(404);
});

test("staff never get what a learner wrote", async ({ page, browser }) => {
  const other = await learner(browser);
  const secret = `prive${randomUUID().slice(0, 8)}`;
  writeText(other.email, LESSON, "w1", secret);
  askLongAgo(other.email, "Hello");
  await staff(page);
  const bodies = collectBodies(page, ["/admin"]);
  const paths = ["", "/learners", `/learners/${other.id}`, "/requests", "/reports", "/content", `/content/${LESSON}`, "/audit"];
  let seen = "";
  for (const path of paths) {
    await page.goto(`/admin${path}`);
    await page.waitForLoadState("networkidle");
    for (const { text } of await bodies()) seen += text;
  }
  expect(seen).toContain(other.email);
  expect(seen).not.toContain(secret);
});
