import { ApiError } from "@/components/test-runner/api";
import type { Notice } from "@/components/test-runner/attempt-session";
import { readObject, type KeyValue } from "@/components/test-runner/learner-storage";
import { createRetrier } from "@/components/test-runner/retrier";
import type { Draft } from "@/lib/checks/types";
import type { CheckApi } from "./api";

const PAUSE_MS = 1_000;

/** Kept on the device until the text is submitted. `startedAt`: when the first key was pressed, by this device's clock. */
type Stored = Draft & { startedAt: number | null };
export type DraftState = {
  text: string;
  startedAt: number | null;
  /** Why the server doesn't have the text yet; null when nothing is wrong. */
  notice: Notice | null;
  /** Why the text couldn't be submitted; null when nothing is wrong. */
  submitNotice: Notice | null;
  submitting: boolean;
  /** The server has a text that can't be changed any more. */
  done: boolean;
};

const draftKey = (checkId: string) => `draft:${checkId}`;
export const forgetDraft = (storage: KeyValue, checkId: string) => storage.removeItem(draftKey(checkId));

/**
 * The text of the writing part: stored on the device at every key, then sent in the background until the
 * server has it. Every change has a higher revision than the text it changes, so the newest one wins on the
 * server and here, in whatever order they arrive. `saved` is what the server had when it made the page.
 */
export function createDraft({
  checkId,
  saved,
  storage,
  api,
}: {
  checkId: string;
  saved: Draft;
  storage: KeyValue;
  api: Pick<CheckApi, "saveDraft" | "submitWriting">;
}) {
  const key = draftKey(checkId);
  function read(): Stored | null {
    const { text, rev, startedAt } = readObject(storage, key) as Partial<Stored>;
    return typeof text === "string" && typeof rev === "number" ? { text, rev, startedAt: startedAt ?? null } : null;
  }

  const kept = read();
  let current: Stored = kept && kept.rev > saved.rev ? kept : { ...saved, startedAt: kept?.startedAt ?? null };
  /** The highest revision that the server is known to have had from here. */
  let sentRev = saved.rev;
  const waiting = () => !state.done && current.rev > sentRev;

  let state: DraftState = {
    text: current.text,
    startedAt: current.startedAt,
    notice: null,
    submitNotice: null,
    submitting: false,
    done: false,
  };
  const listeners = new Set<() => void>();
  function update(changes: Partial<DraftState>) {
    state = { ...state, ...changes };
    listeners.forEach((listener) => listener());
  }

  /** Takes over what another tab with this text has stored since. */
  function refresh() {
    const stored = read();
    if (!stored || state.done || stored.rev <= current.rev) return;
    current = stored;
    update({ text: stored.text, startedAt: stored.startedAt });
  }
  function keep(changes: Partial<Stored>) {
    current = { ...current, ...changes };
    storage.setItem(key, JSON.stringify(current));
    update({ text: current.text, startedAt: current.startedAt });
  }

  const reasonOf = (error: unknown) => (error instanceof ApiError ? error.reason : "unreachable");
  function close() {
    clearTimeout(timer);
    saves.stop();
    forgetDraft(storage, checkId);
    update({ done: true, submitting: false, notice: null, submitNotice: null });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The revision on its way to the server; 0 when there is none. */
  let sending = 0;
  /** True when there is nothing more to send, or no point in trying again by itself. */
  async function save(): Promise<boolean> {
    refresh();
    while (waiting()) {
      const { text, rev } = current;
      sending = rev;
      try {
        const stored = await api.saveDraft(checkId, text, rev);
        if (state.done) return true;
        update({ notice: null });
        if (stored.saved) {
          sentRev = Math.max(sentRev, rev);
          return true; // what was typed meanwhile has its own timer
        }
        // Another device wrote in between. The last text saved wins, which is this one.
        refresh();
        if (current.rev === rev) keep({ rev: stored.rev + 1 });
      } catch (error) {
        if (state.done) return true;
        const reason = reasonOf(error);
        if (reason === "finished") {
          // Another tab or device has submitted.
          close();
          return true;
        }
        update({ notice: reason });
        return reason === "other-account" || reason === "missing" || reason === "rejected";
      } finally {
        if (sending === rev) sending = 0;
      }
    }
    return true;
  }
  const saves = createRetrier(save);

  /** Sends now what is waiting for a pause in the typing. */
  function flush() {
    clearTimeout(timer);
    if (waiting()) saves.run();
  }
  /** The page may be gone in a moment, so the newest text doesn't wait for a save that is on its way. */
  function leave() {
    refresh();
    flush();
    if (waiting() && sending !== current.rev) void save();
  }

  return {
    text: () => state.text,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start() {
      if (state.done) return;
      // Stored at once, so that this device doesn't go back to what it had before.
      refresh();
      if (current.rev > 0) keep({});
      saves.start();
      flush();
    },
    stop() {
      leave();
      saves.stop();
    },
    refresh,
    leave,
    change(text: string) {
      if (state.done || state.submitting || text === state.text) return;
      refresh();
      keep({ text, rev: current.rev + 1, startedAt: current.startedAt ?? Date.now() });
      update({ submitNotice: null });
      clearTimeout(timer);
      timer = setTimeout(saves.run, PAUSE_MS);
    },
    /** Hands in the text on the screen, for good. When that fails, it stays here and can be changed or handed in again. */
    async submit(): Promise<void> {
      if (state.done || state.submitting) return;
      clearTimeout(timer);
      update({ submitting: true, submitNotice: null });
      try {
        await api.submitWriting(checkId, state.text);
      } catch (error) {
        const reason = reasonOf(error);
        if (state.done) return;
        if (reason !== "finished") {
          update({ submitting: false, submitNotice: reason });
          return flush();
        }
      }
      close();
    },
  };
}
