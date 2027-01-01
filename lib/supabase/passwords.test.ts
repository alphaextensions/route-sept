// Runs against the local Supabase: npm run test:db
// Supabase's public API takes passwords from anyone, for any address. Only one that was chosen on this site may ever work.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { AuthApiError, createClient } from "@supabase/supabase-js";
import { afterAll, expect, test, vi } from "vitest";
import { checkPassword, hasPassword, isFreshFromLink, PASSWORD_FOR, setPassword } from "@/lib/chosen-password";
import { env } from "@/lib/env";
import { evenly } from "@/lib/evenly";
import { afterLink } from "@/lib/first-sign-in";
import { TRIES_PER_PAIR } from "@/lib/sign-in-limit";
import { createAdminClient } from "./admin";

const admin = createAdminClient();
/** What anyone can do with the publishable key, which every browser holds. */
const visitor = () =>
  createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const password = "Correct-horse-9-battery";
const made: string[] = [];
const newEmail = () => `password-${randomUUID()}@example.test`;

/** Signs in as the owner of the mailbox does, with the token from the emailed link. */
async function signInByLink(email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const client = visitor();
  const signedIn = await client.auth.verifyOtp({ type: "email", token_hash: data.properties.hashed_token });
  if (signedIn.error) throw signedIn.error;
  made.push(signedIn.data.user!.id);
  return client;
}
async function expectRefused(email: string) {
  const { data, error } = await visitor().auth.signInWithPassword({ email, password });
  expect(["invalid_credentials", "email_not_confirmed"]).toContain(error?.code);
  expect(data.session).toBeNull();
}

afterAll(async () => {
  await Promise.all(made.map((id) => admin.auth.admin.deleteUser(id)));
});

test("a stranger's password, sent to Supabase's own sign-up, opens nothing, whoever confirms the address", async () => {
  const email = newEmail();
  const { data, error } = await visitor().auth.signUp({ email, password });
  expect(error).toBeNull();
  // Nobody is in before the link is used.
  expect(data.session).toBeNull();
  await expectRefused(email);
  // A mail scanner opens the link of that very mail, which confirms the address, and nobody comes to this site.
  const inbox = "http://127.0.0.1:54324/api/v1";
  // The mail server may still be taking the mail in: look until its link is there.
  let token: string | undefined;
  for (let tries = 0; !token && tries < 50; tries++) {
    const { messages } = (await (await fetch(`${inbox}/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages: { ID: string }[] };
    const { HTML = "" } = messages[0] ? ((await (await fetch(`${inbox}/message/${messages[0].ID}`)).json()) as { HTML?: string }) : {};
    token = /token_hash=([^&"]+)/.exec(HTML)?.[1];
    if (!token) await new Promise((done) => setTimeout(done, 100));
  }
  expect(token).toBeTruthy();
  const opened = await visitor().auth.verifyOtp({ type: "email", token_hash: token! });
  expect(opened.data.user?.email_confirmed_at).toBeTruthy();
  made.push(opened.data.user!.id);
  await expectRefused(email);
  expect((await visitor().auth.signInWithPassword({ email, password })).error?.code).toBe("invalid_credentials");
});

test("a signed-in learner's session can't be used to add a password, past this site", async () => {
  const email = newEmail();
  const learner = await signInByLink(email);
  await learner.auth.updateUser({ password });
  await expectRefused(email);
});

test("the database takes one password for each note, within a minute, and drops every other write", async () => {
  const email = newEmail();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const { id } = data.user;
  made.push(id);
  const set = async (attributes: object) => void expect((await admin.auth.admin.updateUserById(id, attributes)).error).toBeNull();
  const works = async (typed = password) => (await visitor().auth.signInWithPassword({ email, password: typed })).error === null;
  let leave = "";
  const note = async () => void (leave = (await admin.rpc("note_password", { p_user: id }).throwOnError()).data as string);
  /** As the site does it: with the leave that the database gave. */
  const setWith = (typed: string, which = leave) => set({ password: typed, app_metadata: { password_leave: which } });
  const second = `${password}-2`;
  expect(await works()).toBe(false);
  await set({ password });
  expect(await works()).toBe(false);
  await note();
  await admin.from("password_notes").update({ at: new Date(Date.now() - 61_000).toISOString() }).eq("user_id", id).throwOnError();
  await setWith(password);
  expect(await works()).toBe(false);

  await note();
  // Not without the leave, which then still waits.
  await set({ password });
  expect(await works()).toBe(false);
  await setWith(password);
  expect(await works()).toBe(true);
  // The leave itself is kept nowhere in the account.
  expect((await admin.auth.admin.getUserById(id)).data.user!.app_metadata).not.toHaveProperty("password_leave");
  // It is used up, and the old one stays, also through other changes of the account.
  await setWith(second);
  await set({ user_metadata: { a: 1 } });
  expect([await works(), await works(second)]).toEqual([true, false]);
  // A write that arrives after a newer leave was given is too late.
  await note();
  const old = leave;
  await note();
  await setWith(second, old);
  expect([await works(), await works(second)]).toEqual([true, false]);
  await setWith(second);
  expect([await works(), await works(second)]).toEqual([false, true]);
  await set({ app_metadata: { [PASSWORD_FOR]: null } });
  expect(await works(second)).toBe(false);
});

/** What app/auth/confirm does with a link: spends it, and sees to the password. `chosen`: what was chosen at sign-up in this browser. */
async function spendLink(email: string, chosen: string | null, type: "magiclink" | "recovery" = "magiclink") {
  const { data, error } = await admin.auth.admin.generateLink({ type, email });
  if (error) throw error;
  const client = visitor();
  const { data: opened, error: refused } = await client.auth.verifyOtp({ type: type === "recovery" ? type : "email", token_hash: data.properties.hashed_token });
  if (refused) throw refused;
  made.push(opened.user!.id);
  return { client, outcome: await afterLink(client as never, opened.session!, true, chosen) };
}
const check = (email: string, typed: string) => checkPassword(email, typed, new Headers());
const isIn = async (client: ReturnType<typeof visitor>) => (await client.auth.getUser()).error === null;
const mine = "violet-tram-orage-42";

test("the password chosen in this browser works once its link is used here, and not before", async () => {
  const email = newEmail();
  expect((await visitor().auth.signInWithOtp({ email })).error).toBeNull();
  expect(await check(email, mine)).toBe("wrong");
  const { client, outcome } = await spendLink(email, mine);
  expect(outcome).toEqual({ fault: null, ended: false, password: "chosen" });
  expect(await isIn(client)).toBe(true);
  expect(await check(email, mine)).toMatchObject({ user: { email } });
  expect(await check(email, `${mine}x`)).toBe("wrong");
});

test("the owner's own password stands, also when a stranger registered the address with theirs before", async () => {
  const email = newEmail();
  // Supabase keeps the first password of an address that isn't confirmed, whatever comes later.
  await visitor().auth.signUp({ email, password });
  await spendLink(email, mine);
  expect(await check(email, mine)).toMatchObject({ user: { email } });
  await expectRefused(email);
});

test("a link used in another browser leaves the account without a password, and asks for one", async () => {
  const email = newEmail();
  await visitor().auth.signUp({ email, password });
  const { client, outcome } = await spendLink(email, null);
  expect(outcome).toEqual({ fault: null, ended: false, password: "asked", removed: false });
  await expectRefused(email);
  expect(await check(email, password)).toBe("wrong");
  // The victim chooses one there.
  expect(await setPassword(client as never, (await client.auth.getUser()).data.user!, mine)).toHaveProperty("done");
  expect(await check(email, mine)).toMatchObject({ user: { email } });
});

test("later links leave the learner's password and other devices alone; a new password ends the others", async () => {
  const email = newEmail();
  const { client: laptop } = await spendLink(email, mine);
  const { client: phone, outcome } = await spendLink(email, null);
  expect(outcome).toEqual({ fault: null, ended: false, password: "as it was" });
  expect(await isIn(laptop)).toBe(true);
  expect(await check(email, mine)).toMatchObject({ user: { email } });

  // Forgot it: the link alone changes nothing, the new password does.
  const { client: reset, outcome: still } = await spendLink(email, null, "recovery");
  expect(still).toMatchObject({ password: "as it was" });
  expect(await check(email, mine)).toMatchObject({ user: { email } });
  expect(isFreshFromLink((await reset.auth.getSession()).data.session!.access_token)).toBe(true);
  expect(await setPassword(reset as never, (await reset.auth.getUser()).data.user!, "another-tram-orage-43")).toHaveProperty("done");
  for (const [who, still] of [[laptop, false], [phone, false], [reset, true]] as const) expect(await isIn(who)).toBe(still);
  expect(await check(email, mine)).toBe("wrong");
  expect(await check(email, "another-tram-orage-43")).toMatchObject({ user: { email } });
  // A session opened by password is no fresh link.
  expect(isFreshFromLink((await reset.auth.getSession()).data.session!.access_token)).toBe(false);
});

test("whoever holds the session of an account with a password can't replace that password past this site, or allow themselves to", async () => {
  const email = newEmail();
  const { client } = await spendLink(email, mine);
  const { id } = (await client.auth.getUser()).data.user!;
  expect((await client.rpc("note_password", { p_user: id })).error).not.toBeNull();
  await client.auth.updateUser({ password });
  await expectRefused(email);
  expect(await check(email, mine)).toMatchObject({ user: { email } });
});

test("someone with a stolen session can't get a password in between the note and the write, or use up the leave", async () => {
  const email = newEmail();
  const { client: stranger } = await spendLink(email, mine);
  const { client } = await spendLink(email, null);
  const user = (await client.auth.getUser()).data.user!;
  const real = fetch;
  // Theirs lands right before ours; then Supabase gives no clear answer to any sign-in.
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (String(url).endsWith(`/admin/users/${user.id}`) && init.method === "PUT") {
      vi.stubGlobal("fetch", real);
      await stranger.auth.updateUser({ password });
    }
    return real(url, init);
  });
  const busy = vi.spyOn(client.auth, "signInWithPassword").mockResolvedValue({ data: { user: null, session: null }, error: new AuthApiError("no", 429, "over_request_rate_limit") });
  expect(await setPassword(client as never, user, "another-tram-orage-43")).toEqual({ saved: "over_request_rate_limit" });
  expect(busy).toHaveBeenCalledTimes(4);
  vi.unstubAllGlobals();
  await expectRefused(email);
  expect(await check(email, mine)).toBe("wrong");
  expect(await check(email, "another-tram-orage-43")).toMatchObject({ user: { email } });
  expect([await isIn(stranger), (await stranger.auth.refreshSession()).error === null]).toEqual([false, false]);
  expect((await admin.from("password_notes").select().eq("user_id", user.id).throwOnError()).data).toEqual([]);
});

test("a leaked password changes nothing, and a leave that stays behind opens nothing", async () => {
  const email = newEmail();
  const { client } = await spendLink(email, mine);
  const { client: stranger } = await spendLink(email, null);
  const user = (await client.auth.getUser()).data.user!;
  await admin.rpc("note_password", { p_user: user.id }).throwOnError();
  await stranger.auth.updateUser({ password });
  await admin.auth.admin.updateUserById(user.id, { password });
  await expectRefused(email);
  expect(await check(email, mine)).toMatchObject({ user: { email } });
});

test("without a password the account has no mark that says it has one", async () => {
  const email = newEmail();
  const { client } = await spendLink(email, mine);
  const { id } = (await client.auth.getUser()).data.user!;
  execFileSync("docker", ["exec", "-i", "supabase_db_route-sept", "psql", "-X", "-q", "-U", "postgres", "-v", `id=${id}`], { input: "update auth.users set encrypted_password = null where id = :'id';" });
  const { user } = (await admin.auth.admin.getUserById(id)).data;
  expect(hasPassword(user!)).toBe(false);
});

test("an account from before, safe and without a password, signs in by link as it did, and may choose one", async () => {
  const email = newEmail();
  await spendLink(email, null);
  const { client, outcome } = await spendLink(email, null);
  expect(outcome).toEqual({ fault: null, ended: false, password: "as it was" });
  expect(hasPassword((await client.auth.getUser()).data.user!)).toBe(false);
  await setPassword(client as never, (await client.auth.getUser()).data.user!, mine);
  expect(hasPassword((await client.auth.getUser()).data.user!)).toBe(true);
});

test("neither the answer nor the time tells an address with an account from one without", async () => {
  const email = newEmail();
  await spendLink(email, mine);
  const answers = [];
  for (const address of [email, newEmail()]) {
    const start = performance.now();
    answers.push(await evenly(() => check(address, "not-the-password-1")));
    const took = performance.now() - start;
    expect(took).toBeGreaterThan(490);
    expect(took).toBeLessThan(700);
  }
  expect(answers).toEqual(["wrong", "wrong"]);
});

test("after ten wrong passwords the right one is not taken either, and a link still signs in", async () => {
  const email = newEmail();
  await spendLink(email, mine);
  for (let i = 0; i < TRIES_PER_PAIR; i++) expect(await check(email, "not-the-password-1")).toBe("wrong");
  expect(await check(email, mine)).toBe("too many");
  // The owner, from another network.
  expect(await checkPassword(email, mine, new Headers({ "x-forwarded-for": "198.51.100.23" }))).toMatchObject({ user: { email } });
  expect(await isIn((await spendLink(email, null)).client)).toBe(true);
});

test("a signed-in learner can't move the account to another address, and nor can the server's key", async () => {
  const [email, other] = [newEmail(), newEmail()];
  const learner = await signInByLink(email);
  const { id } = (await learner.auth.getUser()).data.user!;
  expect((await learner.auth.updateUser({ email: other })).error).not.toBeNull();
  expect((await admin.auth.admin.updateUserById(id, { email: other, email_confirm: true })).error).not.toBeNull();
  const { user } = (await admin.auth.admin.getUserById(id)).data;
  expect(user).toMatchObject({ email });
  expect(user?.new_email).toBeFalsy();
  // Everything else about the account still works, and nobody has the other address.
  expect((await learner.auth.updateUser({ data: { a: 1 } })).error).toBeNull();
  expect((await (await signInByLink(email)).auth.getUser()).data.user?.id).toBe(id);
  expect((await (await signInByLink(other)).auth.getUser()).data.user?.id).not.toBe(id);
  // An account that is only marked as deleted loses its address.
  expect((await admin.auth.admin.deleteUser(id, true)).error).toBeNull();
});

test("signing in by link still works, the first time and later", async () => {
  const email = newEmail();
  for (let i = 0; i < 2; i++) {
    const { data } = await (await signInByLink(email)).auth.getUser();
    expect(data.user?.email).toBe(email);
  }
});

test("the order in which the auth server writes the password and the leave doesn't matter, but both must come in one transaction", async () => {
  const email = newEmail();
  const { client } = await spendLink(email, mine);
  const { id } = (await client.auth.getUser()).data.user!;
  const sql = (input: string) => execFileSync("docker", ["exec", "-i", "supabase_db_route-sept", "psql", "-X", "-q", "-A", "-t", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-v", `id=${id}`], { input }).toString().trim();
  const write = (text: string) => `update auth.users set encrypted_password = '${text}' where id = :'id';`;
  const give = "update auth.users set raw_app_meta_data = raw_app_meta_data || jsonb_build_object('password_leave', (select leave from password_notes where user_id = :'id')) where id = :'id';";
  const kept = () => sql("select encrypted_password from auth.users where id = :'id';");
  const before = kept();
  const note = "select note_password(:'id') \\g /dev/null\n";
  sql(`${note}${write("apart")}${give}`);
  expect(kept()).toBe(before);
  sql(`${note}begin;${give}${write("leave first")}commit;`);
  expect(kept()).toBe("leave first");
  sql(`${note}begin;${write("password first")}${give}commit;`);
  expect(kept()).toBe("password first");
});
