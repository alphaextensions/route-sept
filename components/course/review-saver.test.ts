import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "@/components/test-runner/api";
import { createReviewSaver, type ReviewAnswer } from "./review-saver";

beforeEach(() => {
  vi.useFakeTimers();
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", page);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const settle = () => vi.advanceTimersByTimeAsync(0);
const answer = (id: string, remembered = true): ReviewAnswer => ({ id, remembered, today: "2026-03-01" });

function setup() {
  const send = vi.fn<(answer: ReviewAnswer) => Promise<string>>().mockResolvedValue("2026-03-04");
  const saver = createReviewSaver(send);
  saver.start();
  return { send, saver };
}

test("answers are sent in order, one at a time, and the server says when a phrase comes back", async () => {
  const { send, saver } = setup();
  saver.add(answer("a"));
  saver.add(answer("b", false));
  expect(send).toHaveBeenCalledTimes(1);
  expect(saver.getState()).toEqual({ unsaved: 2, notice: null, dues: {} });
  await settle();
  expect(send.mock.calls).toEqual([[answer("a")], [answer("b", false)]]);
  expect(saver.getState()).toEqual({ unsaved: 0, notice: null, dues: { a: "2026-03-04", b: "2026-03-04" } });
});

test("without a connection nothing is lost, and it is all sent when it returns", async () => {
  const { send, saver } = setup();
  send.mockRejectedValue(new ApiError("unreachable"));
  saver.add(answer("a"));
  await settle();
  saver.add(answer("b"));
  await settle();
  expect(saver.getState()).toMatchObject({ unsaved: 2, notice: "unreachable" });
  send.mockReset().mockResolvedValue("2026-03-04");
  window.dispatchEvent(new Event("online"));
  await settle();
  expect(send.mock.calls.map(([{ id }]) => id)).toEqual(["a", "b"]);
  expect(saver.getState()).toMatchObject({ unsaved: 0, notice: null });
});

test("a phrase that is gone doesn't hold up the others", async () => {
  const { send, saver } = setup();
  send.mockRejectedValueOnce(new ApiError("missing"));
  saver.add(answer("a"));
  saver.add(answer("b"));
  await settle();
  expect(saver.getState()).toEqual({ unsaved: 0, notice: null, dues: { b: "2026-03-04" } });
});

test.each(["other-account", "rejected"] as const)("%s: it says so and doesn't keep trying by itself", async (reason) => {
  const { send, saver } = setup();
  send.mockRejectedValue(new ApiError(reason));
  saver.add(answer("a"));
  await vi.advanceTimersByTimeAsync(120_000);
  expect(send).toHaveBeenCalledTimes(1);
  expect(saver.getState()).toMatchObject({ unsaved: 1, notice: reason });
});
