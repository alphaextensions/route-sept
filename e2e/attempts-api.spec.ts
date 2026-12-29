import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { newEmail, signIn } from "./helpers/sign-in";

/** Calls the API from the page, with the learner's own cookies. */
function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(
    async ([method, path, body]) => {
      const response = await fetch(`/api/attempts${path}`, { method, body });
      const text = await response.text();
      return { status: response.status, cache: response.headers.get("cache-control"), text, json: text ? JSON.parse(text) : null };
    },
    [method, path, body === undefined ? undefined : JSON.stringify(body)] as const,
  );
}

test("a learner takes a test through the API, and nobody else can reach it", async ({ page, browser }) => {
  await page.goto("/sign-in");
  const id = randomUUID();
  const start = { id, paper: "L", setKind: "short" };
  expect(await api(page, "POST", "", start)).toMatchObject({ status: 401, json: { error: "SIGNED_OUT" } });

  await signIn(page, newEmail());
  expect(await api(page, "POST", "", start)).toMatchObject({ status: 200, json: { status: "running", id } });
  const answers = [{ itemId: "l1", position: 2, answeredAt: new Date().toISOString(), rev: 1 }];
  expect((await api(page, "PUT", `/${id}/answers`, { answers, currentIndex: 1 })).status).toBe(204);
  expect(await api(page, "POST", `/${id}/heard`, { itemId: "l2", failed: false })).toMatchObject({ status: 200, json: {} });

  const running = await api(page, "GET", `/${id}`);
  expect(running.json).toMatchObject({ currentIndex: 1, questions: [{ position: 2, rev: 1 }, { heard: true }, ...Array(10).fill({})] });
  expect(running.cache).toContain("no-store");
  expect(running.text).not.toMatch(/"(answer|why|script|level|option_?order|correct|choice)"/i);

  const other = await (await browser.newContext()).newPage();
  await signIn(other, newEmail());
  const missing = { status: 404, json: { error: "NOT_FOUND" } };
  for (const target of [id, randomUUID()]) {
    expect(await api(other, "GET", `/${target}`)).toMatchObject(missing);
    expect(await api(other, "PUT", `/${target}/answers`, { answers, currentIndex: 1 })).toMatchObject(missing);
    expect(await api(other, "POST", `/${target}/heard`, { itemId: "l1", failed: true })).toMatchObject(missing);
    expect(await api(other, "POST", `/${target}/finish`, { answers })).toMatchObject(missing);
  }
  expect(await api(other, "POST", "", start)).toMatchObject(missing);

  const finished = await api(page, "POST", `/${id}/finish`, { answers: [] });
  expect(finished).toMatchObject({ status: 200, json: { status: "finished", total: 12, points: null } });
  expect(finished.json.review[0].chosen).toBe(2);
  expect((await api(page, "GET", `/${id}`)).json).toEqual(finished.json);
  expect(await api(page, "PUT", `/${id}/answers`, { answers, currentIndex: 1 })).toMatchObject({ status: 409 });
});
