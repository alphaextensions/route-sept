import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { keyOf, lookupOf } from "../lib/glossary";
import { checkAccessibility } from "./helpers/accessibility";
import { options, playButton } from "./helpers/listening";

const lookup = lookupOf(JSON.parse(readFileSync("content/glossary/fr-en.json", "utf8")));

test.use({ viewport: { width: 390, height: 844 } });

test("after the listening test, a tap on a French word shows its meaning, and nothing shows it before", async ({ page }) => {
  await page.clock.install();
  // Without the recording the text shows during the test: its words must stay plain there.
  await page.route("**/audio/*", (route) => route.abort());
  const scripts: string[] = [];
  page.on("request", (request) => request.resourceType() === "script" && scripts.push(request.url()));
  await page.goto("/practice/listening");
  await page.getByRole("button", { name: "Start the test" }).click();
  await playButton(page).click();
  await expect(options(page)).toHaveCount(4);
  await expect(page.getByText("Tap a French word")).toHaveCount(0);
  await expect(page.locator("[data-word]")).toHaveCount(0);
  await page.clock.fastForward("11:00");
  await expect(page.getByRole("heading", { name: /^Your result: 0 of 12$/ })).toBeFocused();
  await expect(page.locator("[data-word]")).toHaveCount(0);
  const before = scripts.length;

  const question = page.locator("#question-1");
  await question.locator("summary").click();
  const words = question.locator(".note p").first().locator("[data-word]");
  await expect(words.first()).toBeVisible();
  expect(scripts.length, "the glossary comes only when a question is opened").toBeGreaterThan(before);

  const box = page.locator("[data-meaning]:popover-open");
  const meaningOf = async (at: number) => lookup.get(keyOf(await words.nth(at).innerText()))![0].en;
  await words.nth(0).click();
  await expect(box).toContainText(await meaningOf(0));
  await expect(question.getByRole("status").filter({ hasText: await meaningOf(0) })).toHaveCount(1);
  await checkAccessibility(page, "a meaning");
  // The same word again closes it, and so does a tap elsewhere.
  await words.nth(0).click();
  await expect(box).toHaveCount(0);
  await words.nth(1).click();
  await expect(box).toContainText(await meaningOf(1));
  await words.nth(2).click();
  await expect(box).toHaveCount(1);
  await expect(box).toContainText(await meaningOf(2));
  await question.getByRole("heading", { name: "Why" }).click();
  await expect(box).toHaveCount(0);

  // With the keyboard: one stop for the text, arrows between its words.
  await words.nth(2).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(words.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(box).toContainText(await meaningOf(1));
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await expect(words.nth(1)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(box).toContainText(await meaningOf(1));
  await page.keyboard.press("Tab");
  await expect(box).toHaveCount(0);
  await expect(words.nth(2)).not.toBeFocused();

  // An option's words too.
  await question.locator("li [data-word]").first().click();
  await expect(box).toHaveCount(1);
});
