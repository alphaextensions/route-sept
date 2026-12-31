import { ApiError } from "@/components/test-runner/api";
import type { Notice } from "@/components/test-runner/attempt-session";
import { readObject, type KeyValue } from "@/components/test-runner/learner-storage";
import { createRetrier } from "@/components/test-runner/retrier";
import type { CheckApi } from "./api";

const PAUSE_MS = 1_000;

/** Kept on the device from the first key until the text is submitted. */
type Stored = {
  text: string;
  /** Marks of the texts that the server has had, the newest last. */
  onServer: number[];
  /** When the first key was pressed, by this device's clock. */
  startedAt: number | null;
};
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

/** A number that stands for a text, to recognise it later without keeping it. */
const markOf = (text: string) => [...text].reduce((mark, char) => (mark * 31 + char.codePointAt(0)!) | 0, text.length);
const isSent = ({ text, onServer }: Stored) => onServer.at(-1) === markOf(text);

/**
 * The text of the writing part: stored on the device at every key, then sent in the background until the
 * server has it. `saved` is the server's text when it made the page.
 */
export function createDraft({
  checkId,
  saved,
  storage,
  api,
}: {
  checkId: string;
  saved: string;
  storage: KeyValue;
  api: Pick<CheckApi, "saveDraft" | "submitWriting">;
}) {
  const key = draftKey(checkId);
  function read(): Stored | null {
    const stored = readObject(storage, key) as Partial<Stored>;
    if (typeof stored.text !== "string" || !Array.isArray(stored.onServer)) return null;
    return { text: stored.text, onServer: stored.onServer, startedAt: stored.startedAt ?? null };
  }

  /** The device's text, unless the server had it and has another one since, from another device. */
  function newest(): Stored {
    const mark = markOf(saved);
    const stored = read();
    if (!stored) return { text: saved, onServer: [mark], startedAt: null };
    // One that this device sent earlier only shows that the page is an old one, kept by the browser.
    if (!isSent(stored) || stored.onServer.includes(mark)) return stored;
    return { ...stored, text: saved, onServer: [...stored.onServer, mark] };
  }

  let current = newest();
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
    if (!stored || state.done) return;
    current = stored;
    if (stored.text !== state.text || stored.startedAt !== state.startedAt) {
      update({ text: stored.text, startedAt: stored.startedAt });
    }
  }
  function keep(changes: Partial<Stored>) {
    current = { ...current, ...changes };
    storage.setItem(key, JSON.stringify(current));
    refresh();
  }

  const reasonOf = (error: unknown) => (error instanceof ApiError ? error.reason : "unreachable");
  function close() {
    clearTimeout(timer);
    saves.stop();
    forgetDraft(storage, checkId);
    update({ done: true, submitting: false, notice: null, submitNotice: null });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const saves = createRetrier(async () => {
    refresh();
    if (state.done || isSent(current)) return true;
    const { text } = current;
    try {
      await api.saveDraft(checkId, text);
    } catch (error) {
      const reason = reasonOf(error);
      if (state.done) return true;
      if (reason === "finished") {
        // Another tab or device has submitted.
        close();
        return true;
      }
      update({ notice: reason });
      return reason === "other-account" || reason === "missing" || reason === "rejected";
    }
    refresh();
    // Gone from the device: submitted meanwhile.
    if (state.done || !read()) return true;
    keep({ onServer: [...current.onServer, markOf(text)] });
    update({ notice: null });
    return true;
  });

  /** Sends now what is waiting for a pause in the typing. */
  function flush() {
    clearTimeout(timer);
    if (!state.done && !isSent(current)) saves.run();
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
      saves.start();
      flush();
    },
    stop() {
      flush();
      saves.stop();
    },
    refresh,
    flush,
    change(text: string) {
      if (state.done || state.submitting || text === state.text) return;
      refresh();
      keep({ text, startedAt: current.startedAt ?? Date.now() });
      update({ submitNotice: null });
      clearTimeout(timer);
      timer = setTimeout(saves.run, PAUSE_MS);
    },
    /** Hands in the text for good. When that fails, it stays here and can be changed or handed in again. */
    async submit(): Promise<void> {
      if (state.done || state.submitting) return;
      clearTimeout(timer);
      refresh();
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
