// Runs against the local Supabase: npm run test:db
import { afterEach, beforeEach, expect, test } from "vitest";
import { atOnce, newUser } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { answerCard, countDue, dueCards, dueDays } from "./cards";

const db = createAdminClient();
const TODAY = "2026-03-02";

let a: string;
let b: string;
beforeEach(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterEach(async () => {
  await Promise.all([a, b].map((id) => db.auth.admin.deleteUser(id)));
});

async function addCards(userId: string, cards: Record<string, { due: string; stage?: number }>) {
  const rows = Object.entries(cards).map(([card_id, { due, stage = 0 }]) => ({ user_id: userId, card_id, fr: `fr ${card_id}`, en: `en ${card_id}`, due, stage }));
  await db.from("review_cards").insert(rows).throwOnError();
}

test("cards are due from their day on, the longest waiting first, and only the learner's own", async () => {
  await addCards(a, { c1: { due: TODAY }, c2: { due: "2026-02-20" }, c3: { due: "2026-03-03" } });
  await addCards(b, { b1: { due: TODAY } });
  expect(await dueCards(a, TODAY)).toEqual([
    { id: "c2", fr: "fr c2", en: "en c2", due: "2026-02-20", stage: 0 },
    { id: "c1", fr: "fr c1", en: "en c1", due: TODAY, stage: 0 },
  ]);
  expect(await countDue(a, TODAY)).toBe(2);
  expect(await countDue(a, "2026-03-03")).toBe(3);
  expect(await countDue(a, "2026-01-01")).toBe(0);
});

test("at most 20 cards come at once, but all are counted", async () => {
  await addCards(a, Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`c${i}`, { due: TODAY }])));
  expect(await dueCards(a, TODAY)).toHaveLength(20);
  expect(await dueCards(a, TODAY, 5)).toHaveLength(5);
  expect(await countDue(a, TODAY)).toBe(25);
});

test("the days on which cards come back, in order, each with its number, and only the learner's own", async () => {
  await addCards(a, { c1: { due: "2026-03-05" }, c2: { due: "2026-02-20" }, c3: { due: "2026-03-05" } });
  await addCards(b, { b1: { due: TODAY } });
  expect(await dueDays(a)).toEqual([{ due: "2026-02-20", count: 1 }, { due: "2026-03-05", count: 2 }]);
});

test("more cards than the database gives at once are all counted", async () => {
  await addCards(a, Object.fromEntries(Array.from({ length: 1_203 }, (_, i) => [`c${i}`, { due: i % 2 ? TODAY : "2026-03-05" }])));
  expect(await dueDays(a)).toEqual([{ due: TODAY, count: 601 }, { due: "2026-03-05", count: 602 }]);
});

test("a remembered card comes back after 3, 7, 16, 35 and 35 days", async () => {
  await addCards(a, { c1: { due: TODAY } });
  let day = TODAY;
  const dues: string[] = [];
  for (let i = 0; i < 5; i++) dues.push((day = (await answerCard(a, "c1", { remembered: true, due: day, today: day })).due));
  expect(dues).toEqual(["2026-03-05", "2026-03-12", "2026-03-28", "2026-05-02", "2026-06-06"]);
  expect(await dueCards(a, day)).toEqual([{ id: "c1", fr: "fr c1", en: "en c1", due: day, stage: 4 }]);
});

test("a late answer counts from the day it is given, and a forgotten card starts again tomorrow", async () => {
  await addCards(a, { c1: { due: "2026-02-01", stage: 1 }, c2: { due: TODAY, stage: 3 } });
  expect(await answerCard(a, "c1", { remembered: true, due: "2026-02-01", today: TODAY })).toMatchObject({ stage: 2, due: "2026-03-09" });
  expect(await answerCard(a, "c2", { remembered: false, due: TODAY, today: TODAY })).toMatchObject({ stage: 0, due: "2026-03-03" });
});

test("of two different answers at the same moment one counts, and both devices are told the same", async () => {
  await addCards(a, { c1: { due: TODAY, stage: 2 } });
  const [one, other] = await atOnce(`review_cards where user_id = '${a}'`, "review_cards", [
    () => answerCard(a, "c1", { remembered: true, due: TODAY, today: TODAY }),
    () => answerCard(a, "c1", { remembered: false, due: TODAY, today: TODAY }),
  ]);
  expect(one).toEqual(other);
  expect([[3, "2026-03-18"], [0, "2026-03-03"]]).toContainEqual([one.stage, one.due]);
});

test("the same answer sent again, or many at once, moves the card one step", async () => {
  await addCards(a, { c1: { due: TODAY } });
  await Promise.all(Array.from({ length: 5 }, () => answerCard(a, "c1", { remembered: true, due: TODAY, today: TODAY })));
  expect(await answerCard(a, "c1", { remembered: true, due: TODAY, today: TODAY })).toMatchObject({ stage: 1, due: "2026-03-05" });
  expect(await answerCard(a, "c1", { remembered: false, due: TODAY, today: TODAY })).toMatchObject({ stage: 1, due: "2026-03-05" });
});

test("an answer that arrives again after the phrase has moved on changes nothing, even once it is due again", async () => {
  await addCards(a, { c1: { due: TODAY } });
  const answer = { remembered: true, due: TODAY, today: TODAY };
  expect(await answerCard(a, "c1", answer)).toMatchObject({ stage: 1, due: "2026-03-05" });
  // The reply never came, and the device sends it again days later, as an answer of that day.
  for (const today of ["2026-03-05", "2026-03-06"]) {
    expect(await answerCard(a, "c1", { ...answer, today })).toMatchObject({ stage: 1, due: "2026-03-05" });
  }
  expect(await answerCard(a, "c1", { remembered: true, due: "2026-03-05", today: "2026-03-06" })).toMatchObject({ stage: 2, due: "2026-03-13" });
});

test("another learner's card and an unknown one are not found", async () => {
  await addCards(a, { c1: { due: TODAY } });
  await expect(answerCard(b, "c1", { remembered: true, due: TODAY, today: TODAY })).rejects.toThrow("NOT_FOUND");
  await expect(answerCard(a, "c9", { remembered: true, due: TODAY, today: TODAY })).rejects.toThrow("NOT_FOUND");
  expect(await dueCards(a, TODAY)).toMatchObject([{ id: "c1", stage: 0 }]);
});
