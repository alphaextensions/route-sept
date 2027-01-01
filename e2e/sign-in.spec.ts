import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { checkAccessibility } from "./helpers/accessibility";
import { markOfAccount, moveAccount } from "./helpers/database";
import { emailedLink, enterPassword, newEmail, newPassword, openLink, requestLink, signIn, signUp, pressLink } from "./helpers/sign-in";

const yourProgress = (page: Page) => page.getByRole("heading", { name: "Your progress" });

test("signs in by email link and lands on next", async ({ page }) => {
  const email = newEmail();
  await requestLink(page, email, "/progress?tab=2&from=email");
  const link = await emailedLink(page, email);
  expect(link).toMatch(/^http:\/\/localhost:3100\/auth\/callback\?token_hash=/);
  const opened = await page.goto(link);
  // The address holds the token, so it must not be passed on to another site.
  expect(opened!.headers()["referrer-policy"]).toBe("same-origin");
  const confirmed = page.waitForResponse((response) => response.url().endsWith("/auth/confirm"));
  await page.getByRole("button", { name: "Continue to Route Sept" }).click();
  // It carries the session cookie, so nothing on the way may keep a copy.
  expect((await confirmed).headers()["cache-control"]).toContain("no-store");
  // The first time, it asks for a password before anything else, and goes on without one too.
  await expect(page).toHaveURL(`/account/password?next=${encodeURIComponent("/progress?tab=2&from=email")}`);
  await page.getByRole("link", { name: "Not now: I’ll sign in with emailed links" }).click();
  await expect(page).toHaveURL("/progress?tab=2&from=email");
  await expect(yourProgress(page)).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();

  const session = (await page.context().cookies()).filter((cookie) => cookie.name.startsWith("sb-"));
  expect(session.length).toBeGreaterThan(0);
  expect(session.every((cookie) => cookie.secure)).toBe(true);
});

test("looking at the link, as mail scanners do, leaves it usable", async ({ page }) => {
  const email = newEmail();
  await requestLink(page, email);
  const link = await emailedLink(page, email);
  expect((await page.request.head(link)).ok()).toBe(true);
  expect((await page.request.get(link)).ok()).toBe(true);
  await page.goto(link);
  await openLink(page, link);
  await expect(page).toHaveURL("/today");
});

test("a link opened in a different browser signs in there, even without JavaScript", async ({ page, browser }) => {
  const email = newEmail();
  await requestLink(page, email);
  const link = await emailedLink(page, email);

  const other = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await openLink(other, link);
  await expect(other).toHaveURL("/today");
  await expect(other.getByRole("heading", { name: "Today" })).toBeVisible();
  await other.context().close();
});

test('a used or expired link shows "This link has expired" and a "Send a new link" button', async ({ page, browser }) => {
  const email = newEmail();
  await requestLink(page, email);
  const link = await emailedLink(page, email);
  await openLink(page, link);
  await expect(page).toHaveURL("/today");

  const other = await (await browser.newContext()).newPage();
  await openLink(other, link);
  await expect(other.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  await expect(other).toHaveTitle("This link has expired · Route Sept");
  await expect(other.getByRole("button", { name: "Send a new link" })).toBeVisible();
  await other.context().close();
});

test("a new link can be sent from the expired page, and keeps next", async ({ page }) => {
  const email = newEmail();
  const from = "http://localhost:3100/auth/callback?next=%2Fprogress%3Ftab%3D2";
  await openLink(page, `/auth/callback?token_hash=nonsense&type=email&from=${encodeURIComponent(from)}`);
  await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send a new link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await openLink(page, await emailedLink(page, email));
  await expect(page).toHaveURL("/progress?tab=2");
});

/** The link that Supabase's standard email would hold for this mail. Supabase checks it, then sends the browser on. */
async function standardLink(page: Page, email: string, first: boolean): Promise<string> {
  const ours = new URL(await emailedLink(page, email)).searchParams;
  const link = new URL("http://127.0.0.1:54321/auth/v1/verify");
  link.search = new URLSearchParams({ token: ours.get("token_hash")!, type: first ? "signup" : "magiclink", redirect_to: ours.get("from")! }).toString();
  return link.href;
}

test("Supabase's standard link signs in too, the first time and later, in any browser", async ({ page, browser }) => {
  test.slow();
  const email = newEmail();
  for (let time = 0; time < 2; time++) {
    // Mails to one address must be a few seconds apart.
    if (time) await page.waitForTimeout(5_500);
    await requestLink(page, email, "/progress?tab=2");
    const link = await standardLink(page, email, time === 0);
    const context = await browser.newContext();
    const other = await context.newPage();
    await openLink(other, link);
    // This link never marks the account as safe, so each later one ends the other sessions and asks for a password again.
    await expect(other).toHaveURL("/progress?tab=2");
    await expect(other.getByText(email)).toBeVisible();
    await other.reload();
    await expect(other.getByText(email)).toBeVisible();
    // The session isn't left in the history.
    await other.goBack();
    expect(other.url()).not.toContain("access_token");

    await other.goto(link);
    await expect(other.getByRole("heading", { name: "This link has expired" })).toBeVisible();
    await expect(other).toHaveURL("/sign-in?expired=1&next=%2Fprogress%3Ftab%3D2");
    await context.close();
  }
});

/** Signed out, the download leads to the sign-in page. */
const download = async (who: Page) => (await who.request.get("/api/account/export", { maxRedirects: 0 })).status();

/** Asks Supabase itself, as anyone can with the publishable key. */
const supabase = (page: Page) => {
  const key = /^PUBLISHABLE_KEY="(.*)"$/m.exec(execFileSync("npx", ["--no-install", "supabase", "status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))![1];
  return (path: string, data: object) => page.request.post(`http://127.0.0.1:54321/auth/v1/${path}`, { headers: { apikey: key }, data });
};

test("whoever registered the address first, without its mailbox, never gets in, and only sessions from emailed links are taken", async ({ page, browser }) => {
  test.slow();
  const email = newEmail();
  const auth = supabase(page);
  const password = newPassword();
  const session = await (await auth("signup", { email, password })).json();
  expect(session.access_token).toBeUndefined();
  await page.waitForTimeout(5_500);
  await signIn(page, email);
  expect(await download(page)).toBe(200);
  expect((await auth("token?grant_type=password", { email, password })).status()).toBe(400);
  const stranger = await (await browser.newContext()).newPage();
  await enterPassword(stranger, email, password);
  await expect(stranger.getByText("This email and password don’t go together.")).toBeVisible();
  expect(await download(stranger)).toBe(303);

  // A session that a password opened is real, but doesn't show that its holder has the mailbox.
  const other = newEmail();
  await signUp(stranger, other, password);
  await pressLink(stranger, await emailedLink(stranger, other));
  await expect(stranger).toHaveURL("/today");
  const theirs = await (await auth("token?grant_type=password", { email: other, password })).json();
  await stranger.context().clearCookies();
  const refused = await stranger.request.post("/auth/confirm", {
    headers: { origin: "http://localhost:3100" }, form: { access_token: theirs.access_token, refresh_token: theirs.refresh_token, next: "/today" },
  });
  expect(refused.url()).toContain("/sign-in?expired=1");
  expect(await download(stranger)).toBe(303);
  await stranger.context().close();
});

test("whoever moved their own account to an address is out once its owner signs in, also after bringing their old session back", async ({ page, browser }) => {
  test.slow();
  const [theirs, email] = [newEmail(), newEmail()];
  const attacker = await (await browser.newContext()).newPage();
  await signIn(attacker, theirs);
  const mark = markOfAccount(theirs);
  expect(mark).not.toBe("");
  const cookie = (await attacker.context().cookies()).filter(({ name }) => /^sb-.*-auth-token/.test(name)).sort((a, b) => a.name.localeCompare(b.name)).map(({ value }) => value).join("");
  const { access_token, refresh_token } = JSON.parse(Buffer.from(cookie.replace("base64-", ""), "base64url").toString()) as Record<string, string>;
  // The database refuses this to everybody but its owner; were it ever possible, this is what would follow.
  moveAccount(theirs, email);
  const replayed = await attacker.request.post("/auth/confirm", { headers: { origin: "http://localhost:3100" }, form: { access_token, refresh_token, next: "/today" } });
  expect(replayed.ok()).toBe(true);
  // The attacker is in, but the account isn't marked for the new address.
  expect(await download(attacker)).toBe(200);
  expect(markOfAccount(email)).toBe(mark);

  await page.waitForTimeout(5_500);
  await requestLink(page, email, "/progress");
  await pressLink(page, await emailedLink(page, email));
  // The owner is told, and goes on to where they were going.
  await expect(page.getByRole("heading", { name: "Choose a password" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("this time we signed it out on every other device");
  await checkAccessibility(page, "signed out elsewhere");
  expect(await download(attacker)).toBe(303);
  expect(await download(page)).toBe(200);
  expect(markOfAccount(email)).not.toBe(mark);
  await page.getByRole("link", { name: "Not now: I’ll sign in with emailed links" }).click();
  await expect(page).toHaveURL("/progress");
  await attacker.context().close();
});

test("signing in on another device later leaves this one signed in", async ({ page, browser }) => {
  test.slow();
  const email = newEmail();
  await signIn(page, email);
  await page.waitForTimeout(5_500);
  const second = await (await browser.newContext()).newPage();
  await signIn(second, email);
  expect(await download(second)).toBe(200);
  expect(await download(page)).toBe(200);
  await page.goto("/account");
  await expect(page.getByText("You can be signed in on several devices.")).toBeVisible();
  await second.context().close();
});

test("a callback address with no token shows the expired page", async ({ page }) => {
  await page.goto("/auth/callback");
  await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
});

test("next=https://evil.example is ignored and lands on /today", async ({ page }) => {
  const email = newEmail();
  await signIn(page, email, "https://evil.example");
  await expect(page).toHaveURL("/today");
});

test("a next added to the link by hand is ignored", async ({ page }) => {
  const email = newEmail();
  await requestLink(page, email);
  const link = new URL(await emailedLink(page, email));
  link.searchParams.set("from", "http://localhost:3100/auth/callback?next=%2F%2Fevil.example");
  await openLink(page, link.href);
  await expect(page).toHaveURL("/today");
});

test("a signed-out visit to /progress redirects to /sign-in", async ({ page }) => {
  await page.goto("/progress");
  await expect(page).toHaveURL("/sign-in?next=%2Fprogress");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("a next that is not an address still shows the form", async ({ page }) => {
  await page.goto("/sign-in?next=//");
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
});

test("an address the server rejects is marked on the field", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByLabel("Email")).not.toHaveAttribute("aria-invalid");
  // The browser accepts this; the server does not.
  await page.getByLabel("Email").fill("learner@localhost");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Please enter your email address.");
});

test("the first answer is the same for a new address and one with an account", async ({ page }) => {
  const existing = newEmail();
  await signIn(page, existing);
  await page.context().clearCookies();
  // Longer than auth.email.max_frequency, so this account may be sent another link at once.
  await page.waitForTimeout(6_000);

  // One press each, with no retry: a different first answer must show.
  const firstAnswer = async (email: string) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "Check your email" }).or(main.getByRole("alert"))).toBeVisible();
    return main.innerText();
  };
  const forNewAddress = await firstAnswer(newEmail());
  expect(forNewAddress).toContain("Check your email");
  expect(await firstAnswer(existing)).toBe(forNewAddress);
});

test("signing out ends the session", async ({ page }) => {
  await signIn(page, newEmail(), "/progress");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await page.goto("/progress");
  await expect(page).toHaveURL("/sign-in?next=%2Fprogress");
});

test("controls are at least 44 px high", async ({ page }) => {
  const tallEnough = async (locator: ReturnType<Page["getByRole"]>) =>
    expect((await locator.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await page.goto("/sign-in");
  await tallEnough(page.getByLabel("Email"));
  await tallEnough(page.getByRole("button", { name: "Email me a sign-in link" }));
  await requestLink(page, newEmail());
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeFocused();
  await tallEnough(page.getByRole("link", { name: "Use a different email" }));
  const email = newEmail();
  await requestLink(page, email, "/progress");
  await page.goto(await emailedLink(page, email));
  await tallEnough(page.getByRole("button", { name: "Continue to Route Sept" }));
  await openLink(page, await emailedLink(page, email));
  await tallEnough(page.getByRole("button", { name: "Sign out" }));
});

test("a session that has run out is renewed on the next visit, and again on the one after", async ({ page, context }) => {
  await signIn(page, newEmail());
  const name = /^sb-.*-auth-token/;
  const session = async () => {
    const parts = (await context.cookies()).filter((cookie) => name.test(cookie.name)).sort((a, b) => a.name.localeCompare(b.name));
    const value = parts.map((cookie) => cookie.value).join("").replace("base64-", "");
    return { first: parts[0], count: parts.length, data: JSON.parse(Buffer.from(value, "base64url").toString()) };
  };
  for (let visit = 0; visit < 2; visit++) {
    const { first, data } = await session();
    const old = `base64-${Buffer.from(JSON.stringify({ ...data, expires_at: 1, expires_in: 0 })).toString("base64url")}`;
    await context.clearCookies({ name });
    const base = first.name.replace(/\.\d+$/, "");
    const chunks = old.match(/.{1,3000}/g)!;
    await context.addCookies(chunks.map((value, i) => ({ ...first, name: chunks.length > 1 ? `${base}.${i}` : base, value })));
    await page.goto("/progress");
    await expect(page.getByRole("heading", { name: "Your progress" })).toBeVisible();
    const renewed = (await session()).data;
    expect(renewed.refresh_token).not.toBe(data.refresh_token);
    expect(renewed.expires_at * 1000).toBeGreaterThan(Date.now());
  }
});

test("the session is out of reach of scripts, and no page breaks the content policy", async ({ page }) => {
  const broken: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) broken.push(message.text());
  });
  await signIn(page, newEmail(), "/today");
  for (const path of ["/", "/start", "/learn", "/learn/m01-l1", "/review", "/progress", "/account", "/pricing"]) await page.goto(path, { waitUntil: "networkidle" });
  expect(broken).toEqual([]);
  const session = (await page.context().cookies()).filter(({ name }) => name.includes("auth-token"));
  expect(session.length).toBeGreaterThan(0);
  for (const { name, httpOnly } of session) expect(httpOnly, name).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("auth-token");
});
