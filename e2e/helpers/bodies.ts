import type { Page } from "@playwright/test";

export type Body = { request: string; text: string };

/**
 * Collects what the server sends to this page from now on, for its pages and its API. Calling the function it
 * returns gives everything since the last call, and the page as it is now. A body that can't be read is an error:
 * nobody would know what was in it.
 */
export function collectBodies(page: Page): () => Promise<Body[]> {
  let bodies: Promise<Body>[] = [];
  page.on("response", (response) => {
    const { pathname } = new URL(response.url());
    if (!pathname.startsWith("/api/") && !pathname.startsWith("/start")) return;
    // These have no body.
    if (response.status() === 204 || (response.status() >= 300 && response.status() < 400)) return;
    const request = `${response.request().method()} ${pathname}`;
    const body = response.text().then(
      (text) => ({ request, text }),
      (error) => {
        throw new Error(`Could not read the answer to ${request}`, { cause: error });
      },
    );
    // It is reported by the call below, not while the test is doing something else.
    body.catch(() => {});
    bodies.push(body);
  });
  return async () => {
    const all = bodies;
    bodies = [];
    return [...(await Promise.all(all)), { request: "the page", text: await page.content() }];
  };
}

/** The longest piece of a text that is written the same in JSON and in HTML, where French spaces are changed. */
export const probe = (text: string) =>
  text.split(/["'&<>?!:;\\\n]/).reduce((a, b) => (b.length > a.length ? b : a)).trim();
