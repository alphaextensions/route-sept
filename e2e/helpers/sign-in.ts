import { expect, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { testEmail } from "@/lib/supabase/test-users";

// The local mail inbox that catches everything the local Supabase sends.
const INBOX = "http://127.0.0.1:54324/api/v1";

/** Of an account that is deleted once all tests have run. */
export const newEmail = () => testEmail("e2e");

/** Asks for a link on the sign-in page. Retries, because a second link for one address must wait a few seconds. */
export async function requestLink(page: Page, email: string, next?: string): Promise<void> {
  await page.goto(next === undefined ? "/sign-in" : `/sign-in?next=${encodeURIComponent(next)}`);
  await askForLink(page, email);
}

/** The same, on the sign-in page that is already open. */
export async function askForLink(page: Page, email: string): Promise<void> {
  const sent = page.getByRole("heading", { name: "Check your email" });
  await expect(async () => {
    // An answer slower than the last try waited for: the form is gone by now.
    if (await sent.isVisible()) return;
    await page.getByLabel("Email").fill(email, { timeout: 1_000 });
    await page.getByRole("button", { name: "Email me a sign-in link" }).click({ timeout: 1_000 });
    await expect(sent).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 20_000 });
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
  await page.getByRole("link", { name: "Not now: I’ll sign in with emailed links" }).click();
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
