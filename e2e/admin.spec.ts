import { randomUUID } from "node:crypto";
import { expect, test, type APIResponse, type Browser, type Page, type Request } from "@playwright/test";
import { isMarked } from "@/content/course/steps";
import { addDays } from "@/lib/course/review";
import { formatDay } from "@/lib/format-date";
import { checkAccessibility } from "./helpers/accessibility";
import { collectBodies } from "./helpers/bodies";
import { button, lessonFile, passStep } from "./helpers/course";
import {
  askLongAgo, givePremium, hasAccount, hasPremium, idOf, openReportsBy, reportStep, requestOf, setStaff, timesGiven, writeText,
} from "./helpers/database";
import { newEmail, signIn } from "./helpers/sign-in";
import outline from "../content/course/course.json" with { type: "json" };

const PREMIUM = "m02-l1";
const LESSON = "m01-l1";
const main = (page: Page) => page.getByRole("main");
const nav = (page: Page) => page.getByRole("navigation", { name: "Staff pages" });
/** What an action says when it is done. */
const told = (page: Page, text: string) => expect(page.getByText(text)).toBeFocused();
const form = (page: Page, name: string) => page.getByRole("group", { name, exact: true });

// Staff far from the site's own time zone, in which premium ends.
test.use({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Kolkata" });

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
  const page = await (await browser.newContext({ timezoneId: "America/Toronto" })).newPage();
  const email = newEmail();
  await signIn(page, email, "/account");
  return { page, email, id: idOf(email) };
}

/** Ways to ask for an address: as a page, as a part of one, ahead of a click, and with a form or an action. */
const ways: Record<string, { method?: string; headers?: Record<string, string>; data?: string }> = {
  page: {},
  part: { headers: { RSC: "1" } },
  ahead: { headers: { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": "/_tree" } },
  form: { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, data: "note=x" },
  action: { method: "POST", headers: { "next-action": "7f".padEnd(42, "0"), "content-type": "text/plain", origin: "http://localhost:3100" }, data: "[]" },
};
/** All that an answer tells, but for what changes each time. It may repeat the address, which begins with `first`. */
async function told404(response: APIResponse, first: string) {
  const headers = Object.entries(response.headers()).filter(([name]) => !["date", "etag", "content-length"].includes(name));
  // Every answer has a nonce of its own, in a header and on its scripts.
  const nonce = /'nonce-([^']+)'/.exec(response.headers()["content-security-policy"])![1];
  // Next.js names each request in what it sends: 21 signs, then a letter for what they are the key of.
  const plain = (text: string) => text.replaceAll(nonce, "NONCE").replaceAll(/[\w-]{21}(?=[vm]\\*",)/g, "REQUEST").replaceAll(first, "ASKED");
  return { status: response.status(), headers: headers.map(([name, value]) => [name, plain(value)]), body: plain(await response.text()) };
}

test("for a learner and a signed-out visitor, a staff page is like any address that doesn't exist", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const other = await learner(browser);
  const paths = ["", "/learners", `/learners/${other.id}`, "/requests", "/reports", "/content", `/content/${PREMIUM}`, "/audit"];
  for (const visitor of [page, other.page]) {
    for (const [way, options] of Object.entries(ways)) {
      for (const path of paths) {
        const [staffPage, nothing] = await Promise.all(
          ["admin", "nopee"].map(async (first) => told404(await visitor.request.fetch(`/${first}${path}`, options), first)),
        );
        expect(staffPage, `${way} of /admin${path}`).toEqual(nothing);
        expect(staffPage.status).toBeGreaterThanOrEqual(400);
      }
    }
    // What the browser loads for it, and shows.
    const seen = [];
    for (const path of ["/admin/learners", "/nopee/learners"]) {
      const files: string[] = [];
      const note = (request: Request) => void files.push(request.url().replace(path, ""));
      visitor.on("request", note);
      expect((await visitor.goto(path, { waitUntil: "networkidle" }))?.status()).toBe(404);
      visitor.off("request", note);
      await expect(visitor).toHaveURL(path);
      await expect(visitor).toHaveTitle("Page not found · Route Sept");
      seen.push({ files: files.sort(), text: await main(visitor).innerText() });
    }
    expect(seen[0]).toEqual(seen[1]);
    expect(seen[0].files.length).toBeGreaterThan(1);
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

  const send = (visitor: Page, request: Request, url = request.url()) => {
    const { "next-action": action, "content-type": type, "next-router-state-tree": tree } = request.headers();
    return visitor.request.post(url, {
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
    for (const request of stopped) {
      const [answer, nothing] = [await send(visitor, request), await send(visitor, request, "http://localhost:3100/nopee")];
      expect(answer.ok()).toBe(false);
      expect([answer.status(), await answer.text()]).toEqual([nothing.status(), await nothing.text()]);
    }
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
  await expect(page.getByText("This page is out of date.")).toBeVisible();
  expect(hasPremium(other.email)).toBe(false);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We couldn’t find that page");
});

test("staff see the overview, and reach it from their account", async ({ page, browser }) => {
  // Someone who stopped in the middle of a lesson, for the table of those lessons.
  const other = await learner(browser);
  await other.page.goto("/learn/m01-l1");
  await passStep(other.page, lessonFile("m01-l1").steps[0]);
  await expect(other.page.getByText("Saved", { exact: true })).toBeVisible();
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
  await expect(button(page, "End premium")).toBeFocused();
  await button(page, "End premium").click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(page, "End premium")).toBeFocused();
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

test("a form without a date gives premium once, from two tabs and when it is sent again", async ({ page, browser }) => {
  const other = await learner(browser);
  await staff(page, `/admin/learners/${other.id}`);
  const second = await page.context().newPage();
  await second.goto(`/admin/learners/${other.id}`);
  const [request] = await Promise.all([page.waitForRequest((request) => !!request.headers()["next-action"]), button(page, "Give premium").click()]);
  await told(page, "Premium given. The whole course is open to this learner now.");
  await button(second, "Give premium").click();
  await told(second, "This form was sent before. Check what the page shows now, then try again.");
  const { "next-action": action, "content-type": type } = request.headers();
  const again = await page.request.post(request.url(), {
    headers: { "next-action": action, "content-type": type, origin: "http://localhost:3100" }, data: request.postDataBuffer()!,
  });
  expect(await again.text()).toContain("This form was sent before.");
  expect(timesGiven(other.email)).toBe(1);
  await expect(second.getByRole("region", { name: "What staff did" }).getByRole("listitem")).toHaveCount(1);

  // A form that changed nothing is used up too, and the next one, with a later date, is a new form.
  // What was given is a year, whatever the day is on which the tests run.
  await page.getByLabel("Last day of premium").fill(addDays(new Date().toISOString().slice(0, 10), 30));
  await button(page, "Give premium").click();
  await told(page, "Nothing changed: this learner already has premium at least that long.");
  await page.getByLabel("Last day of premium").fill(addDays(new Date().toISOString().slice(0, 10), 500));
  await button(page, "Give premium").click();
  await told(page, "Premium given. The whole course is open to this learner now.");
  expect(timesGiven(other.email)).toBe(2);
});

test("before the page's script runs, no form puts its fields in the address", async ({ page, browser }) => {
  const other = await learner(browser);
  givePremium(other.email);
  askLongAgo(other.email, "Please");
  reportStep(other.email, "m01-check", "q1", "Which one?");
  await staff(page);
  const still = await browser.newContext({ javaScriptEnabled: false, storageState: await page.context().storageState() });
  const plain = await still.newPage();
  for (const path of ["/learners", `/learners/${other.id}`, "/requests", "/reports", "/audit"]) {
    await plain.goto(`/admin${path}`);
    const forms = main(plain).locator("form");
    expect(await forms.count(), path).toBeGreaterThan(path === "/audit" ? -1 : 0);
    for (const method of await forms.evaluateAll((all) => all.map((form) => (form as HTMLFormElement).method))) expect(method).toBe("post");
    const note = plain.getByLabel(/^(Note|Reason) \(optional\)$/).first();
    if (!(await note.count())) continue;
    await note.fill("private");
    await note.press("Enter");
    await expect(note).toHaveValue("private"); // the page didn't go anywhere
    await expect(plain).toHaveURL(`/admin${path}`);
  }
  await plain.goto("/admin/learners");
  await plain.getByLabel("Email, or how it begins").fill(other.email);
  await plain.getByLabel("Email, or how it begins").press("Enter");
  await expect(plain.getByRole("link", { name: other.email })).toBeVisible();
  await expect(plain).toHaveURL("/admin/learners");
});

test("a search is forgotten when staff sign out", async ({ page }) => {
  const me = await staff(page, "/admin/learners");
  await page.getByLabel("Email, or how it begins").fill(me);
  await button(page, "Search").click();
  await expect(main(page)).toContainText("1 learner whose email begins with");
  const kept = async () => (await page.context().cookies()).find(({ name }) => name === "admin-search");
  expect((await kept())!.expires).toBeLessThan(Date.now() / 1000 + 15 * 60 + 5);
  await page.goto("/account");
  await button(page, "Sign out on this device").click();
  await expect(page).toHaveURL(/\/sign-in/);
  expect(await kept()).toBeUndefined();
});

test("a learner who signs out or deletes the account is told nothing of the staff pages", async ({ page, browser }) => {
  const other = await learner(browser);
  /** The whole answer to the action that this press sends. */
  const answerTo = async (visitor: Page, press: () => Promise<void>) => {
    let request: Request | undefined;
    await visitor.route("**/account", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      request = route.request();
      await route.abort();
    });
    await press();
    await expect.poll(() => !!request).toBe(true);
    await visitor.unroute("**/account");
    const { "next-action": action, "content-type": type } = request!.headers();
    const response = await visitor.request.post(request!.url(), {
      headers: { "next-action": action, "content-type": type, origin: "http://localhost:3100" }, data: request!.postDataBuffer()!, maxRedirects: 0,
    });
    return JSON.stringify([response.headersArray(), await response.text()]);
  };
  const signOut = (visitor: Page) => async () => {
    await visitor.goto("/account");
    await button(visitor, "Sign out on this device").click();
  };
  const second = await learner(browser);
  const left = await answerTo(other.page, signOut(other.page));
  const deleted = await answerTo(second.page, async () => {
    await button(second.page, "Delete my account").click();
    await second.page.getByLabel("To confirm, type the word delete").fill("delete");
    await button(second.page, "Delete everything").click();
  });
  expect(hasAccount(second.email)).toBe(false);
  for (const answer of [left, deleted]) {
    expect(answer).toMatch(/set-cookie/i); // the session's cookies go
    expect(answer.toLowerCase()).not.toContain("admin");
  }
  await staff(page);
  expect(await answerTo(page, signOut(page))).toContain("admin-search=;");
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
  await expect(form(page, `Answer ${no.email}`).getByRole("button", { name: "Decline" })).toBeFocused();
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

  await entry(yes.email).getByRole("button", { name: "Remove the note" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Keep it" }).click();
  await entry(yes.email).getByRole("button", { name: "Remove the note" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove the note" }).click();
  await told(page, "Note removed.");
  await expect(entry(yes.email).filter({ hasText: "Accepted the request" })).toContainText("Note: [removed]");
  await expect(entry(yes.email).filter({ hasText: "Removed a note" })).toContainText(`by ${me}`);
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
  await expect(main(page).getByRole("listitem")).toHaveCount(outline.modules.length * 5 + outline.mocks.length * 4);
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
