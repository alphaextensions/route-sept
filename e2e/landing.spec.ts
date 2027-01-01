import { expect, test, type Page } from "@playwright/test";
import { checkAccessibility } from "./helpers/accessibility";

const SOLUTION = "Il arrive plus détendu.";

/** The page is readable before its script runs, so the first press can come too early. */
async function pressPlay(page: Page, expected: string) {
  await expect(async () => {
    await page.getByRole("button", { name: "Play the recording" }).click({ timeout: 1000 });
    await expect(page.getByRole("button", { name: "Pause the recording" }).or(page.getByText(expected))).toBeVisible({ timeout: 1000 });
  }).toPass();
}

test("a visitor plays and answers the sample question without an account", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Try one question" }).click();
  await expect(page.getByRole("heading", { name: "Try one question now" })).toBeInViewport();

  await expect(page.getByText("What he says")).toHaveCount(0);
  await pressPlay(page, "Pause the recording");
  await expect(page.locator(".wave [data-heard=true]").first()).toBeVisible();
  await page.getByRole("button", { name: "Pause the recording" }).click();
  await expect(page.getByRole("button", { name: "Play the recording" })).toBeVisible();

  await page.getByRole("button", { name: "Il se maintient en forme." }).click();
  await expect(page.getByText("Not this time.")).toBeVisible();
  await expect(page.getByRole("button", { name: SOLUTION })).toContainText("Right answer");
  await expect(page.getByRole("button", { name: "Il se maintient en forme." })).toContainText("Your answer");
  await expect(page.getByText("What he says")).toBeVisible();

  await page.getByRole("button", { name: "Answer again" }).click();
  await page.getByRole("button", { name: SOLUTION }).click();
  await expect(page.getByText("Yes, that’s it.")).toBeVisible();
});

test("a recording that can't be fetched says so", async ({ page }) => {
  await page.route("**/audio/**", (route) => route.abort());
  await page.goto("/");
  await pressPlay(page, "The recording didn’t play.");
  await expect(page.getByText("The recording didn’t play.")).toBeVisible();
});

test("typing scores turns the compass and names the skill to work on", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Reading to work on first")).toBeVisible();
  const listening = page.getByRole("textbox", { name: "Listening" });
  const reading = page.getByRole("textbox", { name: "Reading" });

  // 457 is one point short of NCLC 7 in listening. Retried, because the page is readable before its script runs.
  await expect(async () => {
    await listening.fill("");
    await listening.fill("457");
    await expect(page.getByText("Your scores")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(listening).toHaveAccessibleDescription("NCLC 6");
  await expect(page.getByText("Listening and Reading to work on first")).toBeVisible();
  await listening.fill("458");
  await expect(listening).toHaveAccessibleDescription("NCLC 7");
  await reading.fill("453");
  await expect(page.getByText("All four at NCLC 7 or higher")).toBeVisible();

  await reading.fill("700");
  await expect(reading).toHaveAccessibleDescription("Type a whole number from 0 to 699");
  await expect(page.getByText("All four at NCLC 7 or higher")).toHaveCount(0);
  for (const name of ["Listening", "Reading", "Writing", "Speaking"]) await page.getByRole("textbox", { name }).fill("");
  await expect(page.getByText("Type a score to turn its needle.")).toBeVisible();
});

test("the header stays in view and leads to each section and the test", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  for (const [link, id] of [["What you get", "inside"], ["Score compass", "scores"], ["The course", "course"], ["Questions", "questions"]]) {
    await header.getByRole("link", { name: link }).click();
    await expect(page.locator(`#${id}`)).toBeInViewport();
    await expect(header).toBeInViewport();
  }
  await expect(header.getByRole("link", { name: "Take the test" })).toHaveAttribute("href", "/start");
});

test("the page leads to the initial test, and says what it does and doesn't score", async ({ page }) => {
  await page.goto("/");
  const main = page.getByRole("main");
  const start = main.getByRole("link", { name: "Take the initial test" });
  await expect(start).toHaveCount(2);
  for (const link of await start.all()) await expect(link).toHaveAttribute("href", "/start");
  await expect(page.getByText("Free, four skills, about 25 minutes. It needs a free account.")).toBeVisible();
  await expect(main.getByRole("link", { name: "Take the listening test" })).toHaveAttribute("href", "/practice/listening");
  // The lessons use the device's own voice, so no accent is promised.
  await expect(main).not.toContainText("Canadian and French voices");
  await expect(page.getByRole("heading", { name: "Four skills, one place to start" })).toBeVisible();
  await expect(main.getByRole("listitem").filter({ hasText: "Find where you stand" })).toContainText("tips, not a score, for writing and speaking");
  await page.getByText("How exact is the initial test?").click();
  await expect(page.getByText("Writing and speaking aren’t scored")).toBeVisible();
  const footer = page.getByRole("navigation", { name: "Footer" });
  await expect(footer.getByRole("link", { name: "Initial test" })).toHaveAttribute("href", "/start");
  await expect(footer.getByRole("link", { name: "Listening test" })).toHaveAttribute("href", "/practice/listening");
});

test("the motion can be paused, and nothing moves for people who ask for less motion", async ({ page }) => {
  await page.goto("/");
  const flakes = page.locator(".snow i").first();
  await expect(flakes).toHaveCSS("animation-play-state", "running");
  const lights = page.locator(".lights").first();
  await expect(lights).toHaveCSS("animation-duration", "13s");
  await page.getByRole("checkbox", { name: "Pause the motion" }).check();
  await expect(lights).toHaveCSS("animation-play-state", "paused");
  await expect(flakes).toHaveCSS("animation-play-state", "paused");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(flakes).toHaveCSS("animation-name", "none");
  await expect(page.locator(".needle").first()).toHaveCSS("animation-name", "none");
  await expect(page.locator(".lights").first()).toBeHidden();
  await expect(page.getByRole("checkbox", { name: "Pause the motion" })).toBeHidden();
});

for (const width of [320, 768, 1280]) {
  test(`no accessibility violations or sideways scrolling at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: SOLUTION }).click();
    await page.getByText("What does it cost?").click();
    await checkAccessibility(page, "landing");
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the page still reads and leads to the test", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Your road toward NCLC 7" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Take the initial test" }).first()).toHaveAttribute("href", "/start");
    await expect(page.locator("audio[controls]")).toBeVisible();
    await expect(page.getByText("NCLC 7 starts at 453 in reading.")).toBeVisible();
    await page.getByText("Is my result official?").click();
    await expect(page.getByText("nobody can promise you one")).toBeVisible();
  });
});

test("the course is described as it is: written with AI help, not yet read by a teacher", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#course")).toContainText("written and cross-checked with AI assistance, and no French teacher has reviewed it yet");
  expect(await page.locator("body").innerText()).not.toMatch(/to NCLC 7/);
});

test("the sample question keeps the focus on the answer that was chosen", async ({ page }) => {
  await page.goto("/");
  const option = page.getByRole("group").filter({ has: page.locator(".sample-option") }).getByRole("button").first();
  await expect(async () => {
    await option.click();
    await expect(option).toHaveAttribute("aria-disabled", "true", { timeout: 500 });
  }).toPass();
  await expect(option).toBeFocused();
});

test("the first stop on a page leads past the menu", async ({ page }) => {
  await page.goto("/pricing");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to the content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});
