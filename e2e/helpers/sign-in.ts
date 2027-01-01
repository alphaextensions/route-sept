import { execFileSync } from "node:child_process";
import { expect, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { testEmail } from "@/lib/supabase/test-users";

// The local mail inbox that catches everything the local Supabase sends.
const INBOX = "http://127.0.0.1:54324/api/v1";

/** Of an account that is deleted once all tests have run. */
export const newEmail = () => testEmail("e2e");

let key: string | undefined;
/** Asks the local Supabase itself, as anyone can with the publishable key. */
export function askSupabase(page: Page, path: string, data: object) {
  key ??= /^PUBLISHABLE_KEY="(.*)"$/m.exec(execFileSync("npx", ["--no-install", "supabase", "status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))![1];
  return page.request.post(`http://127.0.0.1:54321/auth/v1/${path}`, { headers: { apikey: key }, data });
}

/**
 * Has a sign-in link mailed that leads to `next`. The sign-in page doesn't offer these for now (lib/sign-in-by-link.ts), so this asks Supabase
 * as the site would. The mail and the link are the real ones. Retries, because a second link for one address must wait a few seconds.
 */
export async function requestLink(page: Page, email: string, next = "/today"): Promise<void> {
  const callback = `http://localhost:3100/auth/callback?next=${encodeURIComponent(next)}`;
  await expect(async () => {
    expect((await askSupabase(page, `otp?redirect_to=${encodeURIComponent(callback)}`, { email, create_user: true })).status()).toBe(200);
  }).toPass({ timeout: 20_000, intervals: [1_000] });
}

/** The same, to where the sign-in page that is open leads. */
export async function askForLink(page: Page, email: string): Promise<void> {
  await page.waitForURL((url) => url.pathname === "/sign-in");
  await requestLink(page, email, new URL(page.url()).searchParams.get("next") ?? undefined);
}

/** Asks for a link to choose a password, on the page for a forgotten one that is open, and gives the link: it goes out after the answer. */
export async function resetLink(page: Page, email: string, press = "Email me a link"): Promise<string> {
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: press, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeFocused();
  let link = "";
  await expect.poll(async () => (link = await emailedLink(page, email))).toContain("type=recovery");
  return link;
}

/** The sign-in link in the newest mail to this address. */
export async function emailedLink(page: Page, email: string): Promise<string> {
  let id = "";
  await expect
    .poll(async () => {
      const response = await page.request.get(`${INBOX}/search`, { params: { query: `to:${email}` } });
      id = (await response.json()).messages[0]?.ID ?? "";
      return id;
    })
    .not.toBe("");
  const message = await (await page.request.get(`${INBOX}/message/${id}`)).json();
  const href = /href="([^"]+)"/.exec(message.HTML)?.[1];
  if (!href) throw new Error("The sign-in mail has no link");
  return href.replaceAll("&amp;", "&");
}

/** Opens an emailed link and presses the button that signs in. */
export async function pressLink(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await page.getByRole("button", { name: "Continue to Route Sept" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/auth/c"));
}

/** The same, and when the site asks for a password, as it does the first time, goes on without one. */
export async function openLink(page: Page, link: string): Promise<void> {
  await pressLink(page, link);
  if (!new URL(page.url()).pathname.startsWith("/account/password")) return;
  await page.getByRole("link", { name: /^Not now/ }).click();
  await page.waitForURL((url) => url.pathname !== "/account/password");
}

/** What the sign-up page is sent, with a password that the site accepts. */
export async function signUp(page: Page, email: string, password: string, next = "/today"): Promise<void> {
  await page.goto(`/sign-up?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create my account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
}

/** Sends the sign-in page's form with a password, and waits for nothing. */
export async function enterPassword(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/sign-in?next=%2Fprogress");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

export const newPassword = () => `violet-${crypto.randomUUID()}`;

export async function signIn(page: Page, email: string, next?: string): Promise<void> {
  await requestLink(page, email, next);
  await openLink(page, await emailedLink(page, email));
  await expect(page).not.toHaveURL(/\/(sign-in|auth)/);
}

/**
 * This learner's page on another device: signed in, with nothing else of the first device. It borrows the first
 * device's session, to save the wait for another mail.
 */
export async function onSecondDevice(browser: Browser, page: Page, path: string, options: BrowserContextOptions = {}): Promise<Page> {
  const context = await browser.newContext(options);
  await context.addCookies(await page.context().cookies());
  const second = await context.newPage();
  await second.goto(path);
  return second;
}
