// Runs against the local Supabase: npm run test:db
// Supabase's public API takes passwords even though this site never does. None may ever work.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, expect, test } from "vitest";
import { env } from "@/lib/env";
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
  expect(error?.code).toBe("invalid_credentials");
  expect(data.session).toBeNull();
}

afterAll(async () => {
  await Promise.all(made.map((id) => admin.auth.admin.deleteUser(id)));
});

test("a password set by a stranger doesn't open the account once its owner signs in by link", async () => {
  const email = newEmail();
  const { error } = await visitor().auth.signUp({ email, password });
  expect(error).toBeNull();
  await signInByLink(email);
  await expectRefused(email);
});

test("a signed-in learner's session can't be used to add a password", async () => {
  const email = newEmail();
  const learner = await signInByLink(email);
  await learner.auth.updateUser({ password });
  await expectRefused(email);
});

test("a password set with the server's key doesn't work either", async () => {
  const email = newEmail();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.push(data.user.id);
  await expectRefused(email);
  await admin.auth.admin.updateUserById(data.user.id, { password });
  await expectRefused(email);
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
