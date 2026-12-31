import { ApiError, type FailureReason } from "@/components/test-runner/api";
import { createRetrier } from "@/components/test-runner/retrier";

/** `today`: the learner's day when they answered, YYYY-MM-DD. */
export type ReviewAnswer = { id: string; remembered: boolean; today: string };
export type SaverState = {
  /** Answers that the server doesn't have yet. */
  unsaved: number;
  /** Why not; null when nothing is wrong. */
  notice: FailureReason | null;
  /** The day each saved phrase comes back, by its id. */
  dues: Record<string, string>;
};

/**
 * Sends the answers of a review in the background while the learner goes on. They are kept only as long as the page is
 * open: a phrase whose answer never arrives is simply due again. `send` returns the day the phrase comes back.
 */
export function createReviewSaver(send: (answer: ReviewAnswer) => Promise<string>) {
  const waiting: ReviewAnswer[] = [];
  let state: SaverState = { unsaved: 0, notice: null, dues: {} };
  const listeners = new Set<() => void>();
  function update(changes: Partial<SaverState>) {
    state = { ...state, unsaved: waiting.length, ...changes };
    listeners.forEach((listener) => listener());
  }

  /** True when there is nothing more to send, or no point in trying again by itself. */
  async function save(): Promise<boolean> {
    while (waiting.length) {
      const [answer] = waiting;
      try {
        const due = await send(answer);
        waiting.shift();
        update({ notice: null, dues: { ...state.dues, [answer.id]: due } });
      } catch (error) {
        const reason = error instanceof ApiError ? error.reason : "unreachable";
        if (reason !== "missing") {
          update({ notice: reason });
          return reason === "other-account" || reason === "rejected";
        }
        // The server has no such phrase any more, so there is nothing to save.
        waiting.shift();
        update({ notice: null });
      }
    }
    return true;
  }
  const saves = createRetrier(save);

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start: saves.start,
    stop: saves.stop,
    add(answer: ReviewAnswer) {
      waiting.push(answer);
      update({});
      saves.run();
    },
  };
}
