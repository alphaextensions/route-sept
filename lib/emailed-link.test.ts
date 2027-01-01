// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { createAdminClient } from "@/lib/supabase/admin";
import { mailLink, mailPasswordLink } from "./emailed-link";

const later: (() => Promise<void>)[] = [];
vi.mock("next/server", () => ({ after: (work: () => Promise<void>) => void later.push(work) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const { admin } = createAdminClient().auth;
const made: string[] = [];
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => void (logged = vi.spyOn(console, "error").mockImplementation(() => {})));
afterEach(() => logged.mockRestore());
afterAll(async () => void (await Promise.all(made.map((id) => admin.deleteUser(id)))));

const unknown = () => `password-${randomUUID()}@example.test`;
async function known() {
  const { data, error } = await admin.createUser({ email: unknown(), email_confirm: true });
  if (error) throw error;
  made.push(data.user.id);
  return data.user.email!;
}
/** The mail is asked for once the answer is out. */
async function forgot(email: string) {
  const answer = await mailPasswordLink(email, null);
  await Promise.all(later.splice(0).map((work) => work()));
  return answer;
}
/** The same steps for an address with an account and for one without. */
async function both<T>(steps: (email: string) => Promise<T>): Promise<T> {
  const [one, other] = [await steps(await known()), await steps(unknown())];
  expect(one).toEqual(other);
  return one;
}

test("a link right after a forgotten password gets the same answer with and without an account", async () => {
  await both(async (email) => [await forgot(email), await mailLink(email, "/today"), await forgot(email)]);
});

test("a dozen requests in a row are answered the same with and without an account", async () => {
  const answers = await both(async (email) => {
    const all = [];
    for (let i = 0; i < 12; i++) all.push(await forgot(email));
    return all;
  });
  expect(answers[0]).toBeNull();
  for (const answer of answers.slice(1)) expect(answer).toMatch(/asked for a moment ago/);
});
