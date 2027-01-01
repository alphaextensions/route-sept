// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { afterAll, expect, test, vi } from "vitest";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  clientOf, forgetPasswordTry, LINKS_PER_ADDRESS, LINKS_PER_CLIENT, PASSWORD_LINKS_PER_ADDRESS, takeLink, takePasswordTry, TRIES_PER_ADDRESS,
  TRIES_PER_CLIENT, TRIES_PER_PAIR,
} from "./sign-in-limit";

const db = createAdminClient();
// The real time: every count clears away what is older than a day before its own, and other tests count at the same moment. With a
// time long ago, theirs would clear away what is counted here.
const NOW = new Date();
const used = new Set([NOW.toISOString()]);
const later = (minutes: number) => {
  const at = new Date(NOW.getTime() + minutes * 60_000);
  used.add(at.toISOString());
  return at;
};
afterAll(async () => {
  for (const table of ["sign_in_links", "password_tries"]) await db.from(table).delete().in("at", [...used]).throwOnError();
});

const someone = () => `${randomUUID()}@example.test`;
let last = 0;
/** A visitor from a network that no other test uses. */
const from = (address = `2001:db8:${(++last).toString(16)}:${Math.floor(Math.random() * 65_535).toString(16)}::1`) => new Headers({ "x-forwarded-for": address });
const allowed = (outcomes: boolean[]) => outcomes.filter(Boolean).length;

const mayAskForLink = async (email: string, visitor: Headers, at: Date) => (await takeLink(email, "sign-in", visitor, at)) === "ok";

test("one address gets so many links in an hour, whoever asks and however it is written; then again", async () => {
  const email = someone();
  const ask = (at: Date) => takeLink(Math.random() < 0.5 ? email : email.toUpperCase(), "sign-in", from(), at);
  for (let i = 0; i < LINKS_PER_ADDRESS; i++) expect(await ask(later(i))).toBe("ok");
  expect(await ask(later(59))).toBe("too many");
  expect(await ask(later(61))).toBe("ok");
  expect(await takeLink(someone(), "sign-in", from(), NOW)).toBe("ok");
});

test("after a link to an address the next one waits, whoever asks, also many at once; one that waits isn't counted", async () => {
  vi.stubEnv("LINK_WAIT_SECONDS", "");
  const email = someone();
  const outcomes = await Promise.all(Array.from({ length: LINKS_PER_ADDRESS + 5 }, () => takeLink(email, "sign-in", from(), NOW)));
  expect(outcomes.toSorted()).toEqual(["ok", ...Array(LINKS_PER_ADDRESS + 4).fill("wait")]);
  expect(await takeLink(email, "sign-in", from(), later(59 / 60))).toBe("wait");
  expect(await takeLink(email, "sign-in", from(), later(61 / 60))).toBe("ok");
  vi.unstubAllEnvs();
});

test("links for a forgotten password, which may mail nothing, don't use up those that sign in; the wait is the same for both", async () => {
  const email = someone();
  for (let i = 0; i < PASSWORD_LINKS_PER_ADDRESS; i++) expect(await takeLink(email, "password", from(), later(i))).toBe("ok");
  expect(await takeLink(email, "password", from(), later(PASSWORD_LINKS_PER_ADDRESS))).toBe("too many");
  // A stranger who goes on asking keeps nobody out for longer than this.
  expect(PASSWORD_LINKS_PER_ADDRESS).toBeLessThanOrEqual(3);
  expect(await takeLink(email, "sign-in", from(), later(PASSWORD_LINKS_PER_ADDRESS - 1 + 1 / 60))).toBe("wait");
  for (let i = 0; i < LINKS_PER_ADDRESS; i++) expect(await takeLink(email, "sign-in", from(), later(PASSWORD_LINKS_PER_ADDRESS + i))).toBe("ok");
  expect(await takeLink(email, "sign-in", from(), later(30))).toBe("too many");
  // Nor the other way round.
  const other = someone();
  for (let i = 0; i < LINKS_PER_ADDRESS; i++) await takeLink(other, "sign-in", from(), later(i));
  expect(await takeLink(other, "password", from(), later(30))).toBe("ok");
});

test("one visitor asks for so many links in an hour, for whatever addresses, also many at once", async () => {
  const visitor = from();
  const outcomes = await Promise.all(Array.from({ length: LINKS_PER_CLIENT + 5 }, () => mayAskForLink(someone(), visitor, NOW)));
  expect(allowed(outcomes)).toBe(LINKS_PER_CLIENT);
  expect(await mayAskForLink(someone(), visitor, later(61))).toBe(true);
});

test("neither the email nor the network address is stored", async () => {
  await mayAskForLink(someone(), from("203.0.113.77"), NOW);
  const { data } = await db.from("sign_in_links").select().eq("at", NOW.toISOString()).throwOnError();
  expect(data.length).toBeGreaterThan(0);
  expect(JSON.stringify(data)).not.toMatch(/example|203\.0/);
  for (const row of data) expect(row.address).toMatch(/^[0-9a-f]{64}$/);
});

test.each([
  ["203.0.113.7", "203.0.113.7"], ["203.0.113.7, 10.0.0.1", "203.0.113.7"], ["::ffff:203.0.113.7", "203.0.113.7"],
  ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"], ["2001:0DB8:0001::9", "2001:db8:1:0"], ["127.0.0.1", null], ["::1", null], ["", null],
])("a visitor from %s counts as %s", (address, client) => {
  expect(clientOf(new Headers({ "x-forwarded-for": address }))).toBe(client);
});

test("a visitor gets so many wrong passwords in an hour for one address, also many at once; the owner elsewhere goes on", async () => {
  const [email, stranger] = [someone(), from()];
  const tries = await Promise.all(Array.from({ length: TRIES_PER_PAIR + 5 }, () => takePasswordTry(email.toUpperCase(), stranger, NOW)));
  expect(tries.filter((id) => id !== null)).toHaveLength(TRIES_PER_PAIR);
  expect(await takePasswordTry(email, stranger, later(59))).toBeNull();
  expect(await takePasswordTry(email, from(), later(1))).not.toBeNull();
  expect(await takePasswordTry(someone(), stranger, later(1))).not.toBeNull();
  // And a link, whatever was tried.
  expect(await mayAskForLink(email, from(), later(1))).toBe(true);
  expect(await takePasswordTry(email, stranger, later(61))).not.toBeNull();
});

test("a visitor whose network isn't known has the same limit for one address", async () => {
  const email = someone();
  for (let i = 0; i < TRIES_PER_PAIR; i++) expect(await takePasswordTry(email, new Headers(), NOW)).not.toBeNull();
  expect(await takePasswordTry(email, new Headers(), NOW)).toBeNull();
});

test("one visitor gets so many wrong passwords in an hour for whatever addresses", async () => {
  const visitor = from();
  for (let i = 0; i < TRIES_PER_CLIENT; i++) expect(await takePasswordTry(someone(), visitor, NOW)).not.toBeNull();
  expect(await takePasswordTry(someone(), visitor, later(59))).toBeNull();
  expect(await takePasswordTry(someone(), visitor, later(61))).not.toBeNull();
});

test("many networks together get so many for one address, and then its owner still gets a link", async () => {
  const email = someone();
  for (let i = 0; i < TRIES_PER_ADDRESS; i++) expect(await takePasswordTry(email, from(), NOW)).not.toBeNull();
  expect(await takePasswordTry(email, from(), later(1))).toBeNull();
  expect(await mayAskForLink(email, from(), later(1))).toBe(true);
  expect(await takePasswordTry(email, from(), later(61))).not.toBeNull();
});

test("a right password doesn't count, and neither address is stored", async () => {
  const [email, visitor] = [someone(), from("203.0.113.78")];
  for (let i = 0; i < TRIES_PER_PAIR + 3; i++) await forgetPasswordTry((await takePasswordTry(email, visitor, NOW))!);
  const id = (await takePasswordTry(email, visitor, NOW))!;
  const { data } = await db.from("password_tries").select().eq("id", id).single().throwOnError();
  expect(JSON.stringify(data)).not.toMatch(/example|203\.0/);
  for (const value of [data.address, data.client]) expect(value).toMatch(/^[0-9a-f]{64}$/);
});
