import { beforeEach, expect, test, vi } from "vitest";
import { ServerFault } from "@/lib/attempts/errors";

const mocks = vi.hoisted(() => ({ verifiedUser: vi.fn(), askForAccess: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/auth", () => ({ verifiedUser: mocks.verifiedUser }));
vi.mock("@/lib/course/requests", () => ({ askForAccess: mocks.askForAccess }));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
const { requestAccess } = await import("./actions");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.verifiedUser.mockResolvedValue({ id: "me" });
  mocks.askForAccess.mockResolvedValue("ok");
});

function send(fields: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries({ learner: "me", ...fields })) form.set(name, value);
  return requestAccess({ note: "", testDate: "" }, form);
}

test("line breaks count once, as the form counts them, and both fields may be empty", async () => {
  const lines = "x\r\n".repeat(249) + "xx"; // 500 characters in the browser
  await send({ note: lines });
  expect(mocks.askForAccess).toHaveBeenLastCalledWith("me", { note: lines.replaceAll("\r\n", "\n"), testDate: null });
  await send({ note: "  " });
  expect(mocks.askForAccess).toHaveBeenLastCalledWith("me", { note: "", testDate: null });
  expect(mocks.refresh).toHaveBeenCalledTimes(2);
});

test("nothing is kept, and what was typed comes back, for a longer text, a wrong date, another account or nobody", async () => {
  const long = "x".repeat(501);
  expect(await send({ note: long })).toMatchObject({ note: long, noteError: expect.stringContaining("500") });
  expect(await send({ note: "a", testDate: "2020-01-01" })).toMatchObject({ note: "a", testDate: "2020-01-01", dateError: expect.any(String) });
  expect(await send({ note: "a", learner: "you" })).toMatchObject({ note: "a", error: expect.stringContaining("Another account") });
  mocks.verifiedUser.mockResolvedValue(null);
  expect(await send({ note: "a" })).toMatchObject({ note: "a", signIn: true });
  expect(mocks.askForAccess).not.toHaveBeenCalled();
  expect(mocks.refresh).not.toHaveBeenCalled();
});

test("a fault is logged by its code only, and the learner can try again", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.askForAccess.mockRejectedValue(new ServerFault("57014"));
  expect(await send({ note: "Between us" })).toMatchObject({ note: "Between us", error: expect.stringContaining("try again") });
  expect(log.mock.calls).toEqual([["Request for access not saved:", "57014"]]);
});
