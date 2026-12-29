import { createRetrier } from "./retrier";

/** The server's time in milliseconds, at the moment `performance.now()` said `at`. */
export type ServerTime = { server: number; at: number };

/** On a slow, uneven connection "halfway" can be seconds off, and too much would end the test early. */
const MOST_ADDED_MS = 1_000;

/** The server read its clock about halfway between sending the request and receiving the response. */
export const timing = (serverNow: string, sentAt: number, receivedAt: number): ServerTime => ({
  server: Date.parse(serverNow) + Math.min((receivedAt - sentAt) / 2, MOST_ADDED_MS),
  at: receivedAt,
});

const CHECK_MS = 1_000;
const DRIFT_MS = 2_000;

/**
 * Server time that runs on the browser's monotonic clock, so that setting the device's clock changes
 * nothing. That clock can stand still while a phone sleeps, so when the page is shown again, or the two
 * clocks drift apart, `measure` asks the server. Until it answers, the learner keeps the benefit of the doubt.
 */
export function createServerClock(start: ServerTime, measure: () => Promise<ServerTime>) {
  let time = start;
  const gap = () => Date.now() - performance.now();
  let lastGap = gap();
  let timer: ReturnType<typeof setInterval> | undefined;

  const measuring = createRetrier(async () => {
    try {
      time = await measure();
      return true;
    } catch {
      return false;
    }
  });
  const onShown = () => {
    if (document.visibilityState === "visible") measuring.run();
  };
  const checkDrift = () => {
    if (Math.abs(gap() - lastGap) < DRIFT_MS) return;
    lastGap = gap();
    measuring.run();
  };

  return {
    now: () => time.server + performance.now() - time.at,
    start() {
      measuring.start();
      document.addEventListener("visibilitychange", onShown);
      timer = setInterval(checkDrift, CHECK_MS);
    },
    stop() {
      measuring.stop();
      document.removeEventListener("visibilitychange", onShown);
      clearInterval(timer);
    },
  };
}
