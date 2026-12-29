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

  await page.getByRole("button", { name: "Il est en forme." }).click();
  await expect(page.getByText("Not this time.")).toBeVisible();
  await expect(page.getByRole("button", { name: SOLUTION })).toContainText("Right answer");
  await expect(page.getByRole("button", { name: "Il est en forme." })).toContainText("Your answer");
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

test("moving the needle shows the lowest scores for that level", async ({ page }) => {
  await page.goto("/");
  const listening = page.getByRole("listitem").filter({ hasText: "39 questions in 35 minutes" });
  await expect(listening).toContainText("458 of 699");
  const level = page.getByRole("slider", { name: "Level to reach" });
  await level.press("ArrowRight");
  await expect(level).toHaveAttribute("aria-valuetext", "NCLC 8");
  await expect(listening).toContainText("503 of 699");
  await level.press("Home");
  await expect(listening).toContainText("331 of 699");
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
    await expect(page.getByRole("heading", { name: "Your road to NCLC 7" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Take the listening test" }).first()).toHaveAttribute("href", "/practice/listening");
    await expect(page.locator("audio[controls]")).toBeVisible();
    await expect(page.getByText("458 of 699")).toBeVisible();
    await page.getByText("Is my result official?").click();
    await expect(page.getByText("nobody can promise you one")).toBeVisible();
  });
});
