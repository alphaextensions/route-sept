import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AttemptError } from "@/lib/attempts/errors";
import { PUT } from "./[card]/route";

const apiUser = vi.hoisted(() => vi.fn());
const answerCard = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ apiUser }));
vi.mock("@/lib/course/cards", () => ({ answerCard }));

const id = "0cc175b9c0f1b6a831c399e269772661";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const kept = { id, fr: "Je bloque.", en: "I'm stuck.", due: day(3), stage: 1 };
const answer = (body: unknown = { remembered: true, due: day(-3), today: day(0) }, card = id, learner = "user-1") =>
  PUT(
    new Request(`http://localhost:3100/api/review/${card}`, { method: "PUT", body: JSON.stringify(body), headers: { "X-Learner": learner } }),
    { params: Promise.resolve({ card }) },
  );

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  apiUser.mockReset().mockResolvedValue({ id: "user-1" });
  answerCard.mockReset().mockResolvedValue(kept);
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

test("an answer moves the learner's own card, counted from the learner's day, and says when it comes back", async () => {
  for (const [remembered, today] of [[true, day(0)], [false, day(-1)], [true, day(1)]] as const) {
    const response = await answer({ remembered, due: day(-3), today });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ due: kept.due });
    expect(answerCard).toHaveBeenLastCalledWith("user-1", id, { remembered, due: day(-3), today });
  }
});

test("a device with a wrong date is answered on the server's day", async () => {
  for (const today of [day(-2), day(2)]) expect((await answer({ remembered: true, due: day(-3), today })).status).toBe(200);
  expect(answerCard.mock.calls.map(([, , { today }]) => today)).toEqual([day(0), day(0)]);
});

test.each([
  null, {}, { remembered: "yes" }, { remembered: undefined }, { due: undefined }, { due: "2026-02-30" }, { due: "soon" }, { today: undefined },
  { today: "2026-02-30" }, { user: "user-2" },
])("400 for wrong content %#", async (changes) => {
  const body = changes && Object.keys(changes).length ? { remembered: true, due: day(-3), today: day(0), ...changes } : changes;
  await expectError(await answer(body), 400, "INVALID");
  expect(answerCard).not.toHaveBeenCalled();
});

test("an address that can't be a card is not found, and neither is another learner's card", async () => {
  for (const card of ["c1", `${id}0`, "../x", "'; --"]) await expectError(await answer(undefined, card), 404, "NOT_FOUND");
  expect(answerCard).not.toHaveBeenCalled();
  answerCard.mockRejectedValue(new AttemptError("NOT_FOUND"));
  await expectError(await answer(), 404, "NOT_FOUND");
});

test("refused when signed out, and for another account than the page was made for", async () => {
  await expectError(await answer(undefined, id, "user-2"), 403, "OTHER_ACCOUNT");
  apiUser.mockResolvedValue(null);
  await expectError(await answer(), 401, "SIGNED_OUT");
  expect(answerCard).not.toHaveBeenCalled();
});

test("a fault is logged without the phrase", async () => {
  answerCard.mockRejectedValue(Object.assign(new Error(kept.fr), { code: "57014" }));
  await expectError(await answer(), 500, "SERVER_ERROR");
  expect(logged.mock.calls).toEqual([["Attempt request failed:", "57014"]]);
});
