import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createServerClock, timing } from "./server-clock";

const SERVER = Date.parse("2026-03-01T10:00:00.000Z");
/** The device: `monotonic` stands still during sleep on some phones, `wall` can be set by hand. */
let monotonic: number;
let wall: number;
let page: EventTarget & { visibilityState: string };
beforeEach(() => {
  vi.useFakeTimers();
  [monotonic, wall] = [5_000, Date.parse("2031-07-01T00:00:00.000Z")];
  vi.spyOn(performance, "now").mockImplementation(() => monotonic);
  vi.spyOn(Date, "now").mockImplementation(() => wall);
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", page);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const pass = async (ms: number) => {
  monotonic += ms;
  wall += ms;
  await vi.advanceTimersByTimeAsync(ms);
};
/** What the server says at this moment, over a connection with no delay. */
const says = (server: number) => ({ server, at: monotonic });

test("half the round trip is added to what the server said, but never more than a second", () => {
  const said = new Date(SERVER).toISOString();
  expect(timing(said, 1_000, 1_600)).toEqual({ server: SERVER + 300, at: 1_600 });
  // Nobody knows which half was slow, and a guess that is too high ends the test early.
  expect(timing(said, 1_000, 13_000)).toEqual({ server: SERVER + 1_000, at: 13_000 });
});

test("the time runs on, whatever is done to the device's clock", async () => {
  const clock = createServerClock(says(SERVER), async () => says(SERVER + 10_000));
  await pass(10_000);
  wall += 3_600_000;
  expect(clock.now()).toBe(SERVER + 10_000);
  wall -= 7_200_000;
  expect(clock.now()).toBe(SERVER + 10_000);
});

test("after a sleep the server is asked again, until it answers", async () => {
  const measure = vi.fn(async () => says(SERVER + 300_000)).mockRejectedValueOnce(new Error("no connection"));
  const clock = createServerClock(says(SERVER), measure);
  clock.start();
  await pass(2_000);
  expect(measure).not.toHaveBeenCalled();
  wall += 290_000; // asleep: only the wall clock went on
  await pass(1_000);
  expect(measure).toHaveBeenCalledTimes(1);
  expect(clock.now()).toBe(SERVER + 3_000);
  await pass(1_000);
  expect(measure).toHaveBeenCalledTimes(2);
  expect(clock.now()).toBe(SERVER + 300_000);
  await pass(10_000);
  expect(measure).toHaveBeenCalledTimes(2);
  clock.stop();
});

test("the server is asked when the page is shown again, but not after stop", async () => {
  const measure = vi.fn(async () => says(SERVER + 60_000));
  const clock = createServerClock(says(SERVER), measure);
  clock.start();
  page.visibilityState = "hidden";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(measure).not.toHaveBeenCalled();
  page.visibilityState = "visible";
  page.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
  expect(clock.now()).toBe(SERVER + 60_000);
  clock.stop();
  page.dispatchEvent(new Event("visibilitychange"));
  expect(measure).toHaveBeenCalledOnce();
});
