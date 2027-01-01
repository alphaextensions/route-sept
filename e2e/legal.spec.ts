import { expect, test } from "@playwright/test";
import { isDraft, operator } from "@/lib/operator";
import { checkAccessibility } from "./helpers/accessibility";

const pages = [
  { path: "/privacy", link: "Privacy", title: "Privacy · Route Sept", heading: "Privacy policy" },
  { path: "/terms", link: "Terms", title: "Terms · Route Sept", heading: "Terms of use" },
];

test.use({ viewport: { width: 390, height: 844 } });

for (const { path, link, title, heading } of pages) {
  test(`a visitor reads ${path} on a phone`, async ({ page }) => {
    expect((await page.goto(path))!.status()).toBe(200);
    await expect(page).toHaveTitle(title);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.getByText("Last updated: January 1, 2027")).toBeVisible();
    await expect(page.getByText("Draft: not yet reviewed")).toHaveCount(isDraft(operator) ? 1 : 0);
    await expect(page.getByText("Independent. Not affiliated")).toBeVisible();
    await checkAccessibility(page, path);
  });

  test(`the list of contents of ${path} leads to each section, with room for a finger`, async ({ page }) => {
    await page.goto(path);
    const links = page.getByRole("navigation", { name: "On this page" }).getByRole("link");
    expect(await links.count()).toBeGreaterThan(5);
    for (const entry of await links.all()) {
      expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await entry.click();
      await expect(page.getByRole("heading", { level: 2, name: (await entry.textContent())!, exact: true })).toBeInViewport();
    }
  });

  test(`the footer leads to ${path}`, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: link, exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  });
}

for (const width of [320, 768, 1024, 1280]) {
  test(`the footer fits ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/terms");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}
