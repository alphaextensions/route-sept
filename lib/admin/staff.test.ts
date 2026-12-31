// Runs against the local Supabase: npm run test:db
import { spawnSync } from "node:child_process";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { makeStaff, newUser } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit, isStaff, requireStaff } from "./staff";

const verifiedUser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ verifiedUser }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));

const db = createAdminClient();
let a: string;
let b: string;
beforeEach(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterEach(async () => {
  await Promise.all([a, b].map((id) => db.auth.admin.deleteUser(id)));
});

test("only those in the staff table are staff, and only while they are in it", async () => {
  await makeStaff(a);
  expect(await isStaff(a)).toBe(true);
  expect(await isStaff(b)).toBe(false);

  verifiedUser.mockResolvedValue({ id: a, email: "staff@example.test" });
  expect(await requireStaff()).toEqual({ id: a, email: "staff@example.test" });
  await db.from("staff").delete().eq("user_id", a).throwOnError();
  await expect(requireStaff()).rejects.toThrow("not found");
});

test("a learner and a signed-out visitor get not found", async () => {
  verifiedUser.mockResolvedValue({ id: b, email: "learner@example.test" });
  await expect(requireStaff()).rejects.toThrow("not found");
  verifiedUser.mockResolvedValue(null);
  await expect(requireStaff()).rejects.toThrow("not found");
});

test("when sign-in can't be checked it is an error, not 'not found'", async () => {
  verifiedUser.mockRejectedValue(new Error("Couldn't check who is signed in"));
  await expect(requireStaff()).rejects.toThrow("Couldn't check who is signed in");
});

test("an action is recorded with who did it, to whom, and outlives both accounts", async () => {
  await makeStaff(a);
  await audit(a, "premium.give", b, { months: 12 });
  await audit(a, "report.resolve", null);
  await Promise.all([a, b].map((id) => db.auth.admin.deleteUser(id)));
  const { data } = await db.from("admin_audit").select("staff_id, action, target_user, detail").eq("staff_id", a).order("id").throwOnError();
  expect(data).toEqual([
    { staff_id: a, action: "premium.give", target_user: b, detail: { months: 12 } },
    { staff_id: a, action: "report.resolve", target_user: null, detail: {} },
  ]);
  await db.from("admin_audit").delete().eq("staff_id", a).throwOnError();
});

test("the staff command adds and removes by email", async () => {
  const { data } = await db.auth.admin.getUserById(a);
  const run = (...args: string[]) => spawnSync(process.execPath, ["scripts/staff.ts", ...args], { encoding: "utf8" });
  const email = data.user!.email!;
  for (const [args, status, staff] of [
    [["add", email.toUpperCase()], 0, true],
    [["add", email], 0, true],
    [["remove", email], 0, false],
    [["add", "nobody@example.test"], 1, false],
    [["promote", email], 1, false],
  ] as const) {
    expect([args[0], run(...args).status]).toEqual([args[0], status]);
    expect(await isStaff(a)).toBe(staff);
  }
});
