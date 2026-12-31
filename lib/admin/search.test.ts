import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { maySearch } from "./search";

const mocks = vi.hoisted(() => ({ verifiedUser: vi.fn(), isStaff: vi.fn() }));
vi.mock("@/lib/auth", () => ({ verifiedUser: mocks.verifiedUser }));
vi.mock("./staff", () => ({ isStaff: mocks.isStaff }));

const never = () => new Promise<never>(() => {});
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  mocks.verifiedUser.mockReset().mockResolvedValue({ id: "u" });
  mocks.isStaff.mockReset().mockResolvedValue(true);
  logged = vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
});
afterEach(() => void vi.useRealTimers());

test("staff may have a search to forget, learners and visitors not", async () => {
  expect(await maySearch()).toBe(true);
  expect(await maySearch("u")).toBe(true);
  mocks.isStaff.mockResolvedValue(false);
  expect(await maySearch()).toBe(false);
  mocks.verifiedUser.mockResolvedValue(null);
  expect(await maySearch()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

test.each(["verifiedUser", "isStaff"] as const)("signing out doesn't wait for %s when it stalls", async (stalled) => {
  mocks[stalled].mockImplementation(never);
  const answer = vi.fn();
  void maySearch().then(answer);
  await vi.advanceTimersByTimeAsync(2_000);
  expect(answer).toHaveBeenCalledExactlyOnceWith(false);
  expect(logged).toHaveBeenCalledOnce();
});

test("a fault doesn't keep anyone signed in", async () => {
  mocks.isStaff.mockRejectedValue(new Error("down"));
  expect(await maySearch()).toBe(false);
});
