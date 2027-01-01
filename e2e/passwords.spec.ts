import { expect, test, type Page } from "@playwright/test";
import { SIGN_IN_BY_LINK } from "@/lib/sign-in-by-link";
import { checkAccessibility } from "./helpers/accessibility";
import { emailedLink, enterPassword, newEmail, newPassword, pressLink, requestLink, resetLink, signIn, signUp } from "./helpers/sign-in";

const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
/** Supabase sends one address a mail every five seconds at most. */
const betweenMails = (page: Page) => page.waitForTimeout(5_500);
/** Signed out, this leads to the sign-in page. */
const isIn = async (page: Page) => (await page.request.get("/api/account/export", { maxRedirects: 0 })).status() === 200;
/** In a browser of its own, as another person or another device. */
const elsewhere = async (page: Page) => (await page.context().browser()!.newContext()).newPage();

/** Signs up and opens the link in this browser. */
async function join(page: Page, email: string, password: string, next?: string) {
  await signUp(page, email, password, next);
  await pressLink(page, await emailedLink(page, email));
}

test("signing up with a password, confirming the address, and signing in with it afterwards", async ({ page }) => {
  const [email, password] = [newEmail(), newPassword()];
  const addresses: string[] = [];
  page.on("request", (request) => void addresses.push(request.url()));
  await page.goto("/sign-in?next=%2Fprogress");
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL("/sign-up?next=%2Fprogress");
  await expect(page).toHaveTitle("Create an account · Route Sept");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await button(page, "Create my account").click();
  await expect(heading(page, "Check your email")).toBeFocused();
  // Nobody is in yet, and what waits in this browser is out of reach of scripts.
  expect(await isIn(page)).toBe(false);
  const waiting = (await page.context().cookies("http://localhost:3100/auth/confirm")).find(({ name }) => name === "sign-up")!;
  expect(waiting).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict", path: "/auth/confirm" });
  expect(Buffer.from(waiting.value, "base64url").toString("latin1")).not.toContain(password);
  // Before the link is used, the password opens nothing.
  const early = await elsewhere(page);
  await enterPassword(early, email, password);
  await expect(main(early).getByRole("alert")).toContainText("is not right");

  await pressLink(page, await emailedLink(page, email));
  // The password stands, so nothing more is asked.
  await expect(page).toHaveURL("/progress");
  expect((await page.context().cookies("http://localhost:3100/auth/confirm")).some(({ name }) => name === "sign-up")).toBe(false);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await enterPassword(page, email, password);
  await expect(page).toHaveURL("/progress");
  await expect(main(page)).toContainText(email);
  expect(addresses.filter((url) => url.includes(password))).toEqual([]);
  await early.context().close();
});

test("someone signs up with another person's address: their password never works, and the owner is asked for one", async ({ page: victim }) => {
  const [email, theirs, mine] = [newEmail(), newPassword(), newPassword()];
  const attacker = await elsewhere(victim);
  await signUp(attacker, email, theirs, "/progress");
  // The victim opens the mail that they never asked for, or a scanner does.
  await pressLink(victim, await emailedLink(victim, email));
  await expect(heading(victim, "Choose a password")).toBeVisible();
  await expect(main(victim)).toContainText("it works only if you open the newest link");
  await enterPassword(attacker, email, theirs);
  await expect(main(attacker).getByRole("alert")).toContainText("is not right");
  expect(await isIn(attacker)).toBe(false);

  await victim.getByLabel("Password").fill(mine);
  await button(victim, "Save my password").click();
  await expect(victim).toHaveURL("/progress");
  await enterPassword(attacker, email, theirs);
  await expect(main(attacker).getByRole("alert")).toContainText("is not right");
  await attacker.context().clearCookies();
  await enterPassword(attacker, email, mine);
  await expect(attacker).toHaveURL("/progress");
  await attacker.context().close();
});

test("a later link signs in and leaves the password alone; a forgotten one is replaced, and the other devices are signed out", async ({ page }) => {
  test.slow();
  const [email, first, second] = [newEmail(), newPassword(), newPassword()];
  await join(page, email, first);
  await expect(page).toHaveURL("/today");
  await betweenMails(page);
  const phone = await elsewhere(page);
  await requestLink(phone, email, "/progress");
  await pressLink(phone, await emailedLink(phone, email));
  await expect(phone).toHaveURL("/progress");
  expect(await isIn(page)).toBe(true);
  await phone.context().clearCookies();
  await enterPassword(phone, email, first);
  await expect(phone).toHaveURL("/progress");

  await betweenMails(page);
  const library = await elsewhere(page);
  await library.goto("/sign-in?next=%2Fprogress");
  await library.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(library).toHaveTitle("Forgot your password? · Route Sept");
  await library.getByLabel("Email").fill(email);
  await button(library, "Email me a link").click();
  await expect(heading(library, "Check your email")).toBeFocused();
  let link = "";
  // It goes out after the answer.
  await expect.poll(async () => (link = await emailedLink(library, email))).toContain("type=recovery");
  await pressLink(library, link);
  await expect(heading(library, "Choose a new password")).toBeVisible();
  // The link alone changes nothing.
  expect(await isIn(page)).toBe(true);
  await library.getByLabel("New password").fill(second);
  await button(library, "Save my password").click();
  await expect(library).toHaveURL("/progress");
  expect([await isIn(page), await isIn(phone), await isIn(library)]).toEqual([false, false, true]);
  await enterPassword(page, email, first);
  await expect(main(page).getByRole("alert")).toContainText("is not right");
  await enterPassword(page, email, second);
  await expect(page).toHaveURL("/progress");
  for (const other of [phone, library]) await other.context().close();
});

test("changing the password on the account page asks for the current one and signs the other devices out", async ({ page }) => {
  const [email, first, second] = [newEmail(), newPassword(), newPassword()];
  await join(page, email, first);
  const phone = await elsewhere(page);
  await enterPassword(phone, email, first);
  await expect(phone).toHaveURL("/progress");

  await page.goto("/account");
  await expect(main(page)).toContainText(SIGN_IN_BY_LINK ? "your password, or with a link that we email you" : "and your password.");
  await page.getByRole("link", { name: "Change your password" }).click();
  await expect(heading(page, "Change your password")).toBeVisible();
  await checkAccessibility(page, "changing the password");
  await page.getByLabel("Current password").fill("not-the-password-1");
  await page.getByLabel("New password").fill(second);
  await button(page, "Save my password").click();
  await expect(main(page).getByRole("alert")).toContainText("That is not your current password.");
  await expect(page.getByLabel("Current password")).toBeFocused();
  // What was typed is still there.
  await expect(page.getByLabel("New password")).toHaveValue(second);
  expect(await isIn(phone)).toBe(true);
  await page.getByLabel("Current password").fill(first);
  await button(page, "Save my password").click();
  await expect(page).toHaveURL(/\/account\?password=saved/);
  await expect(page.getByText("Your password is saved.")).toBeFocused();
  expect([await isIn(page), await isIn(phone)]).toEqual([true, false]);
  await phone.context().close();
});

test("a learner who always used links chooses a password from the account page", async ({ page }) => {
  const [email, password] = [newEmail(), newPassword()];
  await signIn(page, email, "/account");
  await expect(main(page)).toContainText("You have no password yet");
  await page.getByRole("link", { name: "Choose a password" }).click();
  await page.getByLabel("Password").fill(password);
  await button(page, "Save my password").click();
  await expect(page.getByText("Your password is saved.")).toBeFocused();
  const phone = await elsewhere(page);
  await enterPassword(phone, email, password);
  await expect(phone).toHaveURL("/progress");
  await phone.context().close();
});

test("sign-up, sign-in and the forgotten password answer the same with and without an account", async ({ page }) => {
  test.slow();
  const [known, unknown] = [newEmail(), newEmail()];
  await join(page, known, newPassword());
  await page.context().clearCookies();
  await betweenMails(page);
  /** What the page says, and how long it took. One press each: a different first answer must show. */
  const answer = async (path: string, press: string, email: string, password?: string) => {
    await page.goto(path);
    await page.getByLabel("Email").fill(email);
    if (password) await page.getByLabel("Password").fill(password);
    const start = Date.now();
    await button(page, press).click();
    await expect(heading(page, "Check your email").or(main(page).getByRole("alert"))).toBeVisible();
    return { text: await main(page).innerText(), took: Date.now() - start };
  };
  for (const [path, press, password] of [
    ["/sign-in", "Sign in", "not-the-password-1"], ["/forgot-password", "Email me a link", undefined],
    // Each of these at once, which Supabase itself refuses for an account only.
    ...(SIGN_IN_BY_LINK ? ([["/sign-in", "Email me a sign-in link instead", undefined]] as const) : []), ["/forgot-password", "Email me a link", undefined], ["/sign-up", "Create my account", newPassword()],
  ] as const) {
    const [one, other] = [await answer(path, press, known, password), await answer(path, press, unknown, password)];
    expect(one.text, path).toBe(other.text);
    expect(Math.abs(one.took - other.took), path).toBeLessThan(450);
  }
});

test("a link for a forgotten password asks for a new one, also after an unfinished sign-up in the same browser", async ({ page }) => {
  test.slow();
  const [email, first, typed, second] = [newEmail(), newPassword(), newPassword(), newPassword()];
  await join(page, email, first);
  await page.context().clearCookies();
  await betweenMails(page);
  await signUp(page, email, typed);
  await betweenMails(page);
  await page.goto("/forgot-password?next=%2Fprogress");
  await page.getByLabel("Email").fill(email);
  await button(page, "Email me a link").click();
  await expect(heading(page, "Check your email")).toBeVisible();
  let link = "";
  await expect.poll(async () => (link = await emailedLink(page, email))).toContain("type=recovery");
  await pressLink(page, link);
  await expect(heading(page, "Choose a new password")).toBeVisible();
  await expect(page.getByLabel("Current password")).toHaveCount(0);
  await page.getByLabel("New password").fill(second);
  await button(page, "Save my password").click();
  await expect(page).toHaveURL("/progress");
  await enterPassword(page, email, typed);
  await expect(main(page).getByRole("alert")).toContainText("is not right");
  // It is about what was sent, so it goes once that is changed.
  await page.getByLabel("Password").fill(second);
  await expect(main(page).getByRole("alert")).toHaveCount(0);
  await button(page, "Sign in").click();
  await expect(page).toHaveURL("/progress");
});

test("a learner who always used links signs up with a password, opens the link on the phone, and is asked for one there", async ({ page }) => {
  test.slow();
  const [email, password] = [newEmail(), newPassword()];
  await signIn(page, email);
  await betweenMails(page);
  await signUp(page, email, newPassword(), "/progress");
  const phone = await elsewhere(page);
  await pressLink(phone, await emailedLink(phone, email));
  await expect(heading(phone, "Choose a password")).toBeVisible();
  await expect(main(phone)).toContainText("We did not use the password you typed when you signed up");
  await phone.getByLabel("Password").fill(password);
  await button(phone, "Save my password").click();
  await expect(phone).toHaveURL("/progress");
  await enterPassword(page, email, password);
  await expect(page).toHaveURL("/progress");
  await phone.context().close();
});

test("after ten wrong passwords here the right one is refused too, and the page for a forgotten one is the way in", async ({ page }) => {
  test.slow();
  const [email, password] = [newEmail(), newPassword()];
  await join(page, email, password);
  await page.context().clearCookies();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  const alert = main(page).getByRole("alert");
  for (let i = 0; i < 10; i++) {
    await page.getByLabel("Password").fill(`not-the-password-${i}`);
    const answered = page.waitForResponse((response) => response.request().method() === "POST");
    await button(page, "Sign in").click();
    await (await answered).finished();
    await expect(button(page, "Sign in")).toBeEnabled();
    await expect(alert).toContainText("is not right");
  }
  await page.getByLabel("Password").fill(password);
  await button(page, "Sign in").click();
  await expect(alert).toContainText("Too many wrong passwords.");
  await expect(alert).toContainText("Forgot your password?");
  await betweenMails(page);
  await main(page).getByRole("link", { name: "Forgot your password?" }).click();
  await expect(heading(page, "Forgot your password?")).toBeVisible();
  await pressLink(page, await resetLink(page, email));
  await page.getByLabel("New password").fill(newPassword());
  await button(page, "Save my password").click();
  await expect(page).toHaveURL("/today");
});

test("the button of a link takes one press, however often it is pressed", async ({ page }) => {
  const [email, password] = [newEmail(), newPassword()];
  await signUp(page, email, password, "/progress");
  await expect(page).toHaveTitle("Check your email · Route Sept");
  let posts = 0;
  await page.route("**/auth/confirm", async (route) => {
    posts++;
    await new Promise((done) => setTimeout(done, 800));
    await route.continue();
  });
  await page.goto(await emailedLink(page, email));
  await button(page, "Continue to Route Sept").dblclick();
  await expect(page).toHaveURL("/progress");
  expect(posts).toBe(1);
});

test("when a press of that button comes to nothing, it can be pressed again, with Supabase's standard link too", async ({ page }) => {
  await page.clock.install();
  const posts: string[] = [];
  await page.route("**/auth/confirm", async (route) => {
    posts.push(new URLSearchParams(route.request().postData()!).get("access_token")!);
    // The page stays, as when someone stops it.
    await route.abort("aborted");
  });
  await page.goto("/auth/callback?next=%2Fprogress#access_token=one&refresh_token=two");
  await button(page, "Continue to Route Sept").click();
  await expect(button(page, "One moment…")).toHaveAttribute("aria-disabled", "true");
  await page.clock.fastForward(31_000);
  await button(page, "Continue to Route Sept").click();
  await expect(button(page, "One moment…")).toBeVisible();
  expect(posts).toEqual(["one", "one"]);
});

test("signing up again at once keeps the first password for its link, and says so", async ({ page }) => {
  const [email, first] = [newEmail(), newPassword()];
  await signUp(page, email, first, "/progress");
  await page.goto("/sign-up?next=%2Fprogress");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(newPassword());
  await button(page, "Create my account").click();
  const alert = main(page).getByRole("alert");
  await expect(alert).toContainText("that link sets the password you typed then");
  await expect(alert).toBeFocused();
  await pressLink(page, await emailedLink(page, email));
  await expect(page).toHaveURL("/progress");
  await page.context().clearCookies();
  await enterPassword(page, email, first);
  await expect(page).toHaveURL("/progress");
});

test("a fault of ours isn't called an old link", async ({ page }) => {
  await page.goto("/sign-in?failed=1&next=%2Fprogress");
  await expect(heading(page, "We couldn’t sign you in")).toBeVisible();
  await expect(page).toHaveTitle("We couldn’t sign you in · Route Sept");
  await expect(main(page)).toContainText("Something went wrong on our side");
  await checkAccessibility(page, "a fault of ours");
});

test("the pages say plainly when a password was not set or was removed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [why, words] of [["not-set", "was not saved"], ["unsure", "can’t tell whether"], ["removed", "may no longer work"]]) {
    await page.goto(`/sign-in?failed=${why}&next=%2Fprogress`);
    await expect(heading(page, "We couldn’t sign you in")).toBeVisible();
    await expect(main(page)).toContainText(words);
    await expect(button(page, "Send a new link")).toBeVisible();
  }
  await checkAccessibility(page, "a fault that concerns a password");
  await signIn(page, newEmail());
  await page.goto("/account/password?next=%2Fprogress&removed=1");
  await expect(main(page)).toContainText("We removed the old password of this account");
  await checkAccessibility(page, "a password that was removed");
});

test("a password in Japanese that is too long is called so while typing, at its field, and one that fits isn't", async ({ page }) => {
  await page.goto("/sign-up");
  const field = page.getByLabel("Password");
  await expect(page.locator("#password-hint")).toHaveText("At least 10 characters.");
  await expect(page.getByText("By creating an account you agree to the terms of use. The privacy policy says what we store about you.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "terms of use" })).toHaveAttribute("href", "/terms");
  await expect(page.getByRole("main").getByRole("link", { name: "privacy policy" })).toHaveAttribute("href", "/privacy");
  await field.fill("password123");
  await expect(field).toHaveAccessibleDescription("This is one of the first passwords that people try. Choose another one.");
  await field.fill("電車青朝雨花".repeat(4));
  await expect(page.locator("#password-hint")).toHaveText(/good length/i);
  await field.press("End");
  await field.pressSequentially("木");
  await expect(field).toHaveAccessibleDescription(/This password is too long\. Make it shorter/);
  await expect(page.locator("#password-hint")).toHaveAttribute("aria-live", "polite");
  await field.press("Backspace");
  await expect(page.locator("#password-hint")).not.toContainText("too long");
});

test("a new password that is saved but can't sign in yet: the sign-in page says so and names the other way", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sign-in?saved=1&next=%2Fprogress");
  await expect(heading(page, "Sign in")).toBeVisible();
  await expect(main(page).getByRole("alert")).toContainText("Your new password is saved");
  await expect(main(page).getByRole("alert")).toContainText("press “Forgot your password?”");
  await checkAccessibility(page, "a saved password that can't sign in yet");
  await page.screenshot({ path: `${process.env.SHOT ?? test.info().outputPath()}/saved.png` });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the pages are accessible, and every control is at least 44 px high", async ({ page }) => {
    for (const path of ["/sign-in", "/sign-up", "/forgot-password"]) {
      await page.goto(path);
      await checkAccessibility(page, path);
      for (const control of await main(page).locator("a, button, input:not([type=hidden])").all()) expect((await control.boundingBox())!.height, path).toBeGreaterThanOrEqual(44);
    }
    await page.goto("/sign-up");
    await page.getByLabel("Email").fill(newEmail());
    await page.getByLabel("Password").fill("password123");
    await button(page, "Create my account").click();
    await expect(main(page).getByRole("alert")).toContainText("one of the first passwords");
    await checkAccessibility(page, "sign-up with an error");

    const email = newEmail();
    await requestLink(page, email);
    await pressLink(page, await emailedLink(page, email));
    await expect(heading(page, "Choose a password")).toBeVisible();
    await checkAccessibility(page, "choosing a password");
    for (const control of await main(page).locator("a, button, input:not([type=hidden], [hidden])").all()) expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test("by keyboard: the fields in order, showing the password, pasting it, and an error at its field", async ({ page }) => {
    await page.goto("/sign-up");
    await page.getByLabel("Email").focus();
    const email = newEmail();
    await page.keyboard.type(email);
    await page.keyboard.press("Tab");
    const field = page.getByLabel("Password");
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute("autocomplete", "new-password");
    await page.keyboard.type("violet");
    await expect(page.locator("#password-hint")).toHaveText("Too short: use at least 10 characters.");
    await page.keyboard.press("Tab");
    const show = page.getByRole("button", { name: "Show password" });
    await expect(show).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Hide password" })).toBeFocused();
    await expect(field).toHaveAttribute("type", "text");
    await field.fill(email);
    await field.press("Enter");
    const alert = main(page).getByRole("alert");
    await expect(alert).toHaveText("Don’t use your email address as your password.");
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveAccessibleDescription(/Don’t use your email address/);
    // Pasted, as from a password manager.
    await field.evaluate((input: HTMLInputElement) => input.select());
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const password = newPassword();
    await page.evaluate((text) => navigator.clipboard.writeText(text), password);
    await page.keyboard.press("ControlOrMeta+V");
    await expect(field).toHaveValue(password);
    await expect(page.locator("#password-hint")).toContainText("A good length.");
    await page.keyboard.press("Enter");
    await expect(heading(page, "Check your email")).toBeFocused();

    await page.goto("/sign-in");
    await expect(page.getByLabel("Password")).toHaveAttribute("autocomplete", "current-password");
    await expect(page.getByLabel("Email")).toHaveAttribute("autocomplete", "username");
  });
});

test("without JavaScript too: signing up, and signing in with the password", async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  const [email, password] = [newEmail(), newPassword()];
  await join(page, email, password, "/progress");
  await expect(page).toHaveURL("/progress");
  await page.context().clearCookies();
  await enterPassword(page, email, "not-the-password-1");
  await expect(main(page).getByRole("alert")).toContainText("is not right");
  // The password isn't sent back.
  expect(await page.content()).not.toContain("not-the-password-1");
  await enterPassword(page, email, password);
  await expect(page).toHaveURL("/progress");
  await page.context().close();
});
