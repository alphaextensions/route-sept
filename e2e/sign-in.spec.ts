import { expect, test, type Page } from "@playwright/test";
import { emailedLink, newEmail, requestLink, signIn } from "./helpers/sign-in";

const yourProgress = (page: Page) => page.getByRole("heading", { name: "Your progress" });

test("signs in by email link and lands on next", async ({ page }) => {
  const email = newEmail();
  await requestLink(page, email, "/progress?tab=2&from=email");
  const link = await emailedLink(page, email);
  expect(link).toMatch(/^http:\/\/localhost:3100\/auth\/callback\?token_hash=/);
  const callback = page.waitForResponse((response) => response.url() === link);
  await page.goto(link);
  // It carries the session cookie, so nothing on the way may keep a copy.
  expect((await callback).headers()["cache-control"]).toContain("no-store");
  await expect(page).toHaveURL("/progress?tab=2&from=email");
  await expect(yourProgress(page)).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
});

test("a link opened in a different browser signs in there", async ({ page, browser }) => {
  const email = newEmail();
  await requestLink(page, email);
  const link = await emailedLink(page, email);

  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await expect(other).toHaveURL("/progress");
  await expect(other.getByText(email)).toBeVisible();
  await other.context().close();
});

test('a used or expired link shows "This link has expired" and a "Send a new link" button', async ({ page, browser }) => {
  const email = newEmail();
  await requestLink(page, email);
  const link = await emailedLink(page, email);
  await page.goto(link);
  await expect(yourProgress(page)).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await expect(other.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  await expect(other.getByRole("button", { name: "Send a new link" })).toBeVisible();
  await other.context().close();
});

test("a new link can be sent from the expired page, and keeps next", async ({ page }) => {
  const email = newEmail();
  await page.goto("/auth/callback?token_hash=nonsense&type=email");
  await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send a new link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto(await emailedLink(page, email));
  await expect(page).toHaveURL("/progress");
});

test("a callback address with no token shows the expired page", async ({ page }) => {
  await page.goto("/auth/callback");
  await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
});

test("next=https://evil.example is ignored and lands on /progress", async ({ page }) => {
  const email = newEmail();
  await signIn(page, email, "https://evil.example");
  await expect(page).toHaveURL("/progress");
});

test("a next added to the link by hand is ignored", async ({ page }) => {
  const email = newEmail();
  await requestLink(page, email);
  const link = new URL(await emailedLink(page, email));
  link.searchParams.set("from", "http://localhost:3100/auth/callback?next=%2F%2Fevil.example");
  await page.goto(link.href);
  await expect(page).toHaveURL("/progress");
});

test("a signed-out visit to /progress redirects to /sign-in", async ({ page }) => {
  await page.goto("/progress");
  await expect(page).toHaveURL("/sign-in?next=%2Fprogress");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("asking for links too quickly gets a plain message", async ({ page }) => {
  const email = newEmail();
  await requestLink(page, email);
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Too many links have been requested. Please wait a few minutes, then try again.",
  );
  await expect(page.getByLabel("Email")).toHaveValue(email);
});

test("the answer is the same for a new address and one with an account", async ({ page }) => {
  const existing = newEmail();
  await signIn(page, existing);
  await page.context().clearCookies();

  await requestLink(page, newEmail());
  const forNewAddress = await page.getByRole("main").innerText();
  await requestLink(page, existing);
  expect(await page.getByRole("main").innerText()).toBe(forNewAddress);
});

test("signing out ends the session", async ({ page }) => {
  await signIn(page, newEmail());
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
  await signIn(page, newEmail());
  await tallEnough(page.getByRole("button", { name: "Sign out" }));
});
