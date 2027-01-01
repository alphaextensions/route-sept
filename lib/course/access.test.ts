// Runs against the local Supabase: npm run test:db
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { givePremium, newUser } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { canOpen, hasPremium, premiumUntil } from "./access";

vi.mock("./content", async (original) =>
  (await original<typeof import("./content")>()).loadCourse((await import("./test-course")).testBundle));

const db = createAdminClient();
const daysFromNow = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

let a: string;
let b: string;
beforeEach(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterEach(async () => {
  await Promise.all([a, b].map((id) => db.auth.admin.deleteUser(id)));
});

test("a running entitlement to the course is premium, for that learner only", async () => {
  expect(await hasPremium(a)).toBe(false);
  expect(await premiumUntil(a)).toBeNull();
  const expires_at = daysFromNow(30);
  await givePremium(a, { expires_at });
  expect(await hasPremium(a)).toBe(true);
  expect(await premiumUntil(a)).toEqual(new Date(expires_at));
  expect(await hasPremium(b)).toBe(false);
});

test.each([
  ["expired", { expires_at: daysFromNow(-1) }],
  ["not started", { starts_at: daysFromNow(1) }],
  ["revoked", { revoked_at: daysFromNow(-1) }],
])("one that is %s is not premium", async (_, dates) => {
  await givePremium(a, dates);
  expect(await hasPremium(a)).toBe(false);
  expect(await premiumUntil(a)).toBeNull();
});

test("one to another product is not premium", async () => {
  await db.from("entitlements").insert({ user_id: a, product: "other", expires_at: daysFromNow(30) }).throwOnError();
  expect(await hasPremium(a)).toBe(false);
});

test("the last of several running ones counts, revoked ones don't", async () => {
  const last = daysFromNow(60);
  await givePremium(a, { expires_at: last });
  await givePremium(a, { expires_at: daysFromNow(30) });
  await givePremium(a, { expires_at: daysFromNow(90), revoked_at: daysFromNow(-1) });
  expect(await premiumUntil(a)).toEqual(new Date(last));
});

test("the free module is open to every learner, the rest to premium learners", async () => {
  await givePremium(b);
  expect(await canOpen(a, "m01-l1")).toBe("ok");
  expect(await canOpen(a, "m02-l1")).toBe("premium");
  expect(await canOpen(b, "m02-l1")).toBe("ok");
});

test("an unknown lesson and one not written yet are missing for everyone", async () => {
  await givePremium(b);
  for (const user of [a, b]) {
    for (const id of ["m99-l1", "constructor", "", "m02-l2"]) expect(await canOpen(user, id)).toBe("missing");
  }
});

test("a paper of a mock exam needs premium, and only the ones that are written exist", async () => {
  await givePremium(b);
  expect(await canOpen(a, "x01-reading")).toBe("premium");
  expect(await canOpen(b, "x01-reading")).toBe("ok");
  expect(await canOpen(b, "x02-reading")).toBe("missing");
  expect(await canOpen(b, "x01")).toBe("missing");
});
