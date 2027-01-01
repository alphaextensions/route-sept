import { beforeEach, expect, test, vi } from "vitest";
import { leaveOut } from "./actions";

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), saveLeftOut: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/account/service", () => ({ saveLeftOut: mocks.saveLeftOut }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const save = (modules: string[], learner = "user-1") => {
  const form = new FormData();
  form.set("learner", learner);
  modules.forEach((id) => form.append("module", id));
  return leaveOut({}, form);
};
beforeEach(() => {
  mocks.requireUser.mockReset().mockResolvedValue({ id: "user-1" });
  mocks.saveLeftOut.mockReset();
});

test("the modules chosen are saved, but never the last one, and nothing that isn't a module", async () => {
  expect(await save(["m13", "m07", "m07", "m12", "x01", "'; drop"])).toEqual({ saved: true });
  expect(mocks.saveLeftOut.mock.calls).toEqual([["user-1", ["m07", "m13"]]]);
  await save([]);
  expect(mocks.saveLeftOut).toHaveBeenLastCalledWith("user-1", []);
});

test("a page made for another account changes nothing, and a fault is said without details", async () => {
  expect(await save(["m07"], "user-2")).toHaveProperty("error");
  expect(mocks.saveLeftOut).not.toHaveBeenCalled();
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.saveLeftOut.mockRejectedValue(Object.assign(new Error("ann@example.test"), { code: "57014" }));
  expect(await save(["m07"])).toMatchObject({ error: expect.stringContaining("our side") });
  expect(logged.mock.calls).toEqual([["Plan not saved:", "57014"]]);
});
