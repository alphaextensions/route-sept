import { beforeEach, expect, test, vi } from "vitest";
import { finishAttempt, getAttempt } from "./service";

const id = "3f0c8f0e-5a55-4d0e-9f0a-2c1f7f6f1a11";
const maybeSingle = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => {
  const query = { select: () => query, eq: () => query, maybeSingle };
  return { createAdminClient: () => ({ from: () => query, rpc }) };
});

const row = (itemId: string) => ({
  id, paper: "L", set_kind: "short", item_ids: [itemId], option_order: { [itemId]: [2, 0, 3, 1] }, heard: [], read_as_text: [],
  current_index: 0, deadline_at: "2026-03-01T10:10:48Z", finished_at: null, points: null, nclc: null, responses: [],
});
beforeEach(() => void rpc.mockReset());

test("a question missing from the content has its own code", async () => {
  maybeSingle.mockResolvedValue({ data: row("gone"), error: null });
  await expect(getAttempt("user-1", id)).rejects.toMatchObject({ code: "ITEM_NOT_IN_CONTENT" });
});

test("answers that never stop changing have their own code", async () => {
  maybeSingle.mockResolvedValue({ data: row("l1"), error: null });
  rpc.mockResolvedValue({ data: { closed: false, choices: { l1: 1 } }, error: null });
  await expect(finishAttempt("user-1", id, [])).rejects.toMatchObject({ code: "ANSWERS_KEPT_CHANGING" });
  expect(rpc).toHaveBeenCalledTimes(10);
});

test("a database error keeps its code but not its message", async () => {
  maybeSingle.mockResolvedValue({ data: null, error: { code: "23505", message: "Key (l1, secret) exists" } });
  await expect(getAttempt("user-1", id)).rejects.toMatchObject({ code: "23505", message: "23505" });
});
