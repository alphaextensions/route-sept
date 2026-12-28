import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createRetrier } from "./retrier";

let page: EventTarget & { visibilityState?: string };
beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", page);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const settle = () => vi.advanceTimersByTimeAsync(0);

test("tries again with a growing delay until it works", async () => {
  const task = vi.fn<() => Promise<boolean>>().mockResolvedValue(false);
  const retrier = createRetrier(task);
  retrier.start();
  retrier.run();
  await settle();
  const calls = [task.mock.calls.length];
  for (const wait of [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]) {
    await vi.advanceTimersByTimeAsync(wait - 1);
    calls.push(task.mock.calls.length);
    await vi.advanceTimersByTimeAsync(1);
    calls.push(task.mock.calls.length);
  }
  expect(calls).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8]);
  task.mockResolvedValue(true);
  await vi.advanceTimersByTimeAsync(30_000);
  await vi.advanceTimersByTimeAsync(300_000);
  expect(task).toHaveBeenCalledTimes(9);
});

test("tries at once when the connection returns or the page is shown again", async () => {
  const task = vi.fn<() => Promise<boolean>>().mockResolvedValue(false);
  const retrier = createRetrier(task);
  retrier.start();
  retrier.run();
  await settle();
  page.dispatchEvent(new Event("online"));
  await settle();
  expect(task).toHaveBeenCalledTimes(2);
  page.dispatchEvent(new Event("visibilitychange"));
  await settle();
  expect(task).toHaveBeenCalledTimes(3);
  page.visibilityState = "hidden";
  page.dispatchEvent(new Event("visibilitychange"));
  await settle();
  expect(task).toHaveBeenCalledTimes(3);
});

test("a run asked for during another one follows it, never beside it", async () => {
  let finish: (done: boolean) => void = () => {};
  const task = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
  const retrier = createRetrier(task);
  retrier.start();
  retrier.run();
  retrier.run();
  retrier.run();
  expect(task).toHaveBeenCalledTimes(1);
  finish(true);
  await settle();
  expect(task).toHaveBeenCalledTimes(2);
  finish(true);
  await settle();
  expect(task).toHaveBeenCalledTimes(2);
});

test("after stop nothing runs, and start makes it work again", async () => {
  const task = vi.fn<() => Promise<boolean>>().mockResolvedValue(false);
  const retrier = createRetrier(task);
  retrier.start();
  retrier.run();
  retrier.stop();
  await vi.advanceTimersByTimeAsync(60_000);
  page.dispatchEvent(new Event("online"));
  retrier.run();
  await settle();
  expect(task).toHaveBeenCalledTimes(1);
  retrier.start();
  retrier.run();
  await settle();
  expect(task).toHaveBeenCalledTimes(2);
});
