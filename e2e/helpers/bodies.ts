import type { Page } from "@playwright/test";

export type Body = { request: string; text: string };

/**
 * Collects what the server sends to this page from now on, at the addresses that begin with one of `paths`. Calling the function it
 * returns gives everything since the last call, and the page as it is now. A body that can't be read is an error:
 * nobody would know what was in it.
 */
export function collectBodies(page: Page, paths = ["/api/", "/start"]): () => Promise<Body[]> {
  let bodies: Promise<Body>[] = [];
  page.on("response", (response) => {
    const { pathname } = new URL(response.url());
    if (!paths.some((path) => pathname.startsWith(path))) return;
    // Fonts and pictures hold no text.
    if (pathname.startsWith("/_next/static/media/")) return;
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

/**
 * The longest piece of a text that is written the same in every body. HTML changes some signs and French spaces, and
 * the browser reads the accents wrongly in what Next.js sends for a page that is already open, which names no charset.
 */
export const probe = (text: string) =>
  text.split(/["'&<>?!:;\\\n]|\P{ASCII}/u).reduce((a, b) => (b.length > a.length ? b : a)).trim();
