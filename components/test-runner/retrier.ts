const LONGEST_WAIT_MS = 30_000;

/**
 * Runs `task` until it returns true: after a growing delay, and at once when the connection returns
 * or the page is shown again. `task` must not reject. Never runs it twice at the same time.
 */
export function createRetrier(task: () => Promise<boolean>) {
  let started = false;
  let running = false;
  let again = false;
  let waiting = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function run() {
    if (!started) return;
    if (running) {
      again = true;
      return;
    }
    clearTimeout(timer);
    running = true;
    again = false;
    const done = await task();
    running = false;
    waiting = !done;
    failures = done ? 0 : failures + 1;
    if (!started) return;
    if (again) void run();
    else if (!done) timer = setTimeout(run, Math.min(1000 * 2 ** (failures - 1), LONGEST_WAIT_MS));
  }

  const retryNow = () => {
    if (!waiting && !running) return;
    if (document.visibilityState === "visible") void run();
  };

  return {
    start() {
      started = true;
      window.addEventListener("online", retryNow);
      document.addEventListener("visibilitychange", retryNow);
    },
    stop() {
      started = false;
      clearTimeout(timer);
      window.removeEventListener("online", retryNow);
      document.removeEventListener("visibilitychange", retryNow);
    },
    run: () => void run(),
  };
}
