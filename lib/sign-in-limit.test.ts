// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { afterAll, expect, test } from "vitest";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  clientOf, countAsRefused, forgetPasswordTry, LINKS_PER_ADDRESS, LINKS_PER_CLIENT, mayAskForLink, REFUSALS_PER_CLIENT, takePasswordTry, TRIES_PER_ADDRESS,
  TRIES_PER_CLIENT, TRIES_PER_PAIR,
} from "./sign-in-limit";

const db = createAdminClient();
// Far from the times of real links, so that the clean-up of old ones takes none of those away.
const NOW = new Date("2001-03-10T12:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
afterAll(async () => {
  for (const table of ["sign_in_links", "password_tries"]) await db.from(table).delete().lt("at", "2002-01-01").throwOnError();
});

const someone = () => `${randomUUID()}@example.test`;
let last = 0;
/** A visitor from a network that no other test uses. */
const from = (address = `2001:db8:${(++last).toString(16)}:${Math.floor(Math.random() * 65_535).toString(16)}::1`) => new Headers({ "x-forwarded-for": address });
const allowed = (outcomes: boolean[]) => outcomes.filter(Boolean).length;

test("one address gets so many links in an hour, whoever asks and however it is written; then again", async () => {
  const email = someone();
  const ask = (at: Date) => mayAskForLink(Math.random() < 0.5 ? email : email.toUpperCase(), from(), at);
  const outcomes = await Promise.all(Array.from({ length: LINKS_PER_ADDRESS + 5 }, () => ask(NOW)));
  expect(allowed(outcomes)).toBe(LINKS_PER_ADDRESS);
  expect(await ask(later(59))).toBe(false);
  expect(await ask(later(61))).toBe(true);
  expect(await mayAskForLink(someone(), from(), NOW)).toBe(true);
});

test("one visitor asks for so many links in an hour, for whatever addresses, also many at once", async () => {
  const visitor = from();
  const outcomes = await Promise.all(Array.from({ length: LINKS_PER_CLIENT + 5 }, () => mayAskForLink(someone(), visitor, NOW)));
  expect(allowed(outcomes)).toBe(LINKS_PER_CLIENT);
  expect(await mayAskForLink(someone(), visitor, later(61))).toBe(true);
});

test("neither the email nor the network address is stored", async () => {
  await mayAskForLink(someone(), from("203.0.113.77"), NOW);
  const { data } = await db.from("sign_in_links").select().lt("at", "2002-01-01").throwOnError();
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

test("a link that was refused doesn't count as one that was sent", async () => {
  const [email, visitor] = [someone(), from()];
  for (let i = 0; i < LINKS_PER_ADDRESS + 5; i++) {
    const asked = later(i / 60);
    expect(await mayAskForLink(email, visitor, asked)).toBe(true);
    await countAsRefused(email.toUpperCase(), visitor, asked);
  }
  // What was sent still does.
  for (let i = 0; i < LINKS_PER_ADDRESS; i++) expect(await mayAskForLink(email, visitor, later(1 + i / 60))).toBe(true);
  await countAsRefused(someone(), visitor, later(1));
  expect(await mayAskForLink(email, visitor, later(2))).toBe(false);
});

test("a visitor's refusals have a limit of their own, and it ends after an hour", async () => {
  const visitor = from();
  let refused = 0;
  for (; refused <= REFUSALS_PER_CLIENT; refused++) {
    const [email, at] = [someone(), later(refused / 60)];
    if (!(await mayAskForLink(email, visitor, at))) break;
    await countAsRefused(email, visitor, at);
  }
  expect(refused).toBe(REFUSALS_PER_CLIENT);
  expect(await mayAskForLink(someone(), from(), later(1))).toBe(true);
  expect(await mayAskForLink(someone(), visitor, later(63))).toBe(true);
});

test("however often one address is asked for and refused, its owner still gets a link", async () => {
  const [email, stranger] = [someone(), from()];
  for (let i = 0; i < REFUSALS_PER_CLIENT; i++) {
    const at = later(i / 60);
    expect(await mayAskForLink(email, stranger, at)).toBe(true);
    await countAsRefused(email, stranger, at);
  }
  expect(await mayAskForLink(email, stranger, later(2))).toBe(false);
  expect(await mayAskForLink(email, from(), later(2))).toBe(true);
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
