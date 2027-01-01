import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { localDay } from "./api";
import { createReviewApi } from "./review-api";

const answer = { remembered: true, day: "2026-03-01", due: "2026-02-27" };
const replies: Response[] = [];
let sent: [string, object][];
beforeEach(() => {
  sent = [];
  replies.length = 0;
  vi.stubGlobal("fetch", async (path: string, { body }: { body: string }) => {
    sent.push([path, JSON.parse(body)]);
    return replies.shift()!;
  });
});
afterEach(() => vi.unstubAllGlobals());
const send = () => createReviewApi("user-1")("a", answer);

test("an answer is sent with its own day and the day its phrase was due", async () => {
  replies.push(Response.json({ due: "2026-03-04" }));
  await send();
  expect(sent).toEqual([["/api/review/a", { remembered: true, due: "2026-02-27", today: "2026-03-01" }]]);
});

test("a reply that isn't from our server doesn't count as saved", async () => {
  for (const reply of [Response.json({}), Response.json({ ok: true }), new Response("<html>Welcome to the café</html>"), new Response(null, { status: 204 })]) {
    replies.push(reply);
    await expect(send()).rejects.toMatchObject({ reason: "unreachable" });
  }
});

test("a day that is too long ago for the server becomes the day of sending, once", async () => {
  const refused = () => Response.json({ error: "INVALID" }, { status: 400 });
  replies.push(refused(), Response.json({ due: "2026-03-04" }));
  await send();
  expect(sent.map(([, body]) => body)).toEqual([
    { remembered: true, due: "2026-02-27", today: "2026-03-01" }, { remembered: true, due: "2026-02-27", today: localDay() },
  ]);
  replies.push(refused(), refused());
  await expect(send()).rejects.toMatchObject({ reason: "rejected" });
});
