import { beforeEach, expect, test, vi } from "vitest";
import { GET } from "./route";

const verifiedUser = vi.hoisted(() => vi.fn());
const exportData = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ verifiedUser }));
vi.mock("@/lib/account/service", () => ({ exportData }));

const get = () => GET();
beforeEach(() => {
  verifiedUser.mockReset().mockResolvedValue({ id: "user-1", email: "ann@example.test" });
  exportData.mockReset().mockResolvedValue({ exportedAt: "2026-03-01T10:00:00Z", data: { drafts: [{ body: "Salut" }] } });
});

test("the signed-in learner's own data, as a file that nothing on the way keeps", async () => {
  const response = await get();
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="route-sept-\d{4}-\d\d-\d\d\.json"$/);
  expect(response.headers.get("content-type")).toContain("application/json");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(JSON.parse(await response.text())).toEqual({ exportedAt: "2026-03-01T10:00:00Z", data: { drafts: [{ body: "Salut" }] } });
  expect(exportData.mock.calls).toEqual([["user-1", "ann@example.test"]]);
});

test("signed out, it leads to the sign-in page and back to the account", async () => {
  verifiedUser.mockResolvedValue(null);
  const response = await get();
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/sign-in?next=%2Faccount");
  expect(exportData).not.toHaveBeenCalled();
});

test("a fault leads back to the account page, which says so, and is logged by its code only", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  exportData.mockRejectedValue(Object.assign(new Error("ann@example.test"), { code: "57014" }));
  const response = await get();
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/account?download=failed");
  expect(logged.mock.calls).toEqual([["Download of a learner's data failed:", "57014"]]);
  logged.mockRestore();
});
