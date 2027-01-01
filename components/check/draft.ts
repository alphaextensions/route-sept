import { ApiError } from "@/components/test-runner/api";
import type { Notice } from "@/components/test-runner/attempt-session";
import { readObject, type KeyValue, type LearnerStorage } from "@/components/test-runner/learner-storage";
import { createRetrier } from "@/components/test-runner/retrier";
import type { Draft } from "@/lib/checks/types";
import { storable } from "@/lib/storable";
import type { CheckApi } from "./api";

const PAUSE_MS = 1_000;

type Version = { text: string; rev: number };
/**
 * Kept on the device until the text is submitted. `seen`: the last text of the server that this one goes on from, so
 * a higher `rev` means that something here is unsent. `startedAt`: when the first key was pressed, by this device's clock.
 */
type Stored = Version & { seen: Version; startedAt: number | null };
export type DraftState = {
  text: string;
  startedAt: number | null;
  /** The server doesn't have this text yet. */
  unsent: boolean;
  /** Why the server doesn't have the text yet; null when nothing is wrong. */
  notice: Notice | null;
  /** Why the text couldn't be submitted; null when nothing is wrong. */
  submitNotice: Notice | null;
  submitting: boolean;
  /** Another device's text, when the learner has to choose between it and the one here. Nothing is sent until then. */
  other: Version | null;
  /** The server has a text that can't be changed any more. */
  done: boolean;
};

const PREFIX = "draft:";
const draftKey = (checkId: string) => PREFIX + checkId;
export const forgetDraft = (storage: KeyValue, checkId: string) => storage.removeItem(draftKey(checkId));

/** Whether the text that is stored under this name still has to reach the server. */
export function isUnsent(storage: KeyValue, key: string): boolean {
  const { rev, seen } = readObject(storage, key) as Partial<Stored>;
  return typeof rev === "number" && !!seen && rev > seen.rev;
}

/**
 * Removes the texts of this learner's earlier tests, which may have been finished on another device. One typed after this
 * test began is kept: it belongs to a newer test, and this page is an old one.
 */
export function forgetOtherDrafts(storage: LearnerStorage, checkId: string, begunAt: string) {
  for (const key of storage.keys()) {
    if (!key.startsWith(PREFIX) || key === draftKey(checkId)) continue;
    const { startedAt } = readObject(storage, key) as Partial<Stored>;
    if (!startedAt || startedAt < Date.parse(begunAt)) storage.removeItem(key);
  }
}

/** Tells this browser apart from the learner's other devices. All its tabs share it, and the text. */
function deviceId(storage: KeyValue): string {
  const id = storage.getItem("device") ?? crypto.randomUUID();
  storage.setItem("device", id);
  return id;
}

/**
 * The text of the writing part, or of a lesson's writing step: stored on the device at every key, then sent in the
 * background until the server has it. Every change has a higher revision than the text it changes. When another device has changed the
 * text too, neither replaces the other: the learner chooses. `saved` is what the server had when it made the page.
 * `key`: its name on the device. A lesson's text has another one, because a new test removes the drafts of older ones.
 */
export function createDraft({
  checkId,
  saved,
  storage,
  api,
  key = draftKey(checkId),
}: {
  checkId: string;
  saved: Draft;
  storage: KeyValue;
  /** A lesson's text is never handed in, so it does without `submitWriting`. */
  api: Pick<CheckApi, "loadDraft" | "saveDraft"> & Partial<Pick<CheckApi, "submitWriting">>;
  key?: string;
}) {
  function read(): Stored | null {
    const { text, rev, seen, startedAt } = readObject(storage, key) as Partial<Stored>;
    return typeof text === "string" && typeof rev === "number" && seen ? { text, rev, seen, startedAt: startedAt ?? null } : null;
  }

  let current: Stored = read() ?? { text: saved.text, rev: saved.rev, seen: { text: saved.text, rev: saved.rev }, startedAt: null };
  const unsent = () => current.rev > current.seen.rev;
  const waiting = () => !state.done && !state.other && unsent();

  let state: DraftState = {
    text: current.text,
    startedAt: current.startedAt,
    unsent: unsent(),
    notice: null,
    submitNotice: null,
    submitting: false,
    other: null,
    done: false,
  };
  const listeners = new Set<() => void>();
  function update(changes: Partial<DraftState>) {
    state = { ...state, ...changes };
    state.unsent = !state.done && unsent();
    listeners.forEach((listener) => listener());
  }

  /** There is nothing to choose any more once the text here goes on from the other one. */
  function show() {
    const { other } = state;
    update({ text: current.text, startedAt: current.startedAt, other: other && other.rev > current.seen.rev ? other : null });
  }
  /** Takes over what another tab with this text has stored since. */
  function refresh() {
    const stored = read();
    if (!stored || state.done) return;
    if (stored.rev < current.rev || (stored.rev === current.rev && stored.seen.rev <= current.seen.rev)) return;
    current = stored;
    show();
  }
  function keep(changes: Partial<Stored>) {
    current = { ...current, ...changes };
    storage.setItem(key, JSON.stringify(current));
    show();
  }

  /** Works out what the server's draft means for the text here. `sent`: the text that this is the answer to. */
  function receive({ text, rev, writer }: Draft, sent?: string) {
    if (state.done) return;
    refresh();
    update({ notice: null });
    if (rev <= current.seen.rev) return;
    const seen = { text, rev };
    // Nothing in it is new: it is what the text here goes on from, or the same.
    const known = [current.text, current.seen.text, sent].includes(text) || (writer === deviceId(storage) && rev < current.rev);
    if (known) keep({ seen, rev: Math.max(current.rev, text === current.text ? rev : rev + 1) });
    // While finishing, the learner has just agreed to the text on the screen and no other.
    else if (unsent() || state.submitting || state.other) update({ other: seen });
    else keep({ ...seen, seen });
  }

  const reasonOf = (error: unknown) => (error instanceof ApiError ? error.reason : "unreachable");
  function close() {
    clearTimeout(timer);
    saves.stop();
    storage.removeItem(key);
    update({ done: true, submitting: false, notice: null, submitNotice: null, other: null });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The revision on its way to the server; 0 when there is none. */
  let sending = 0;
  /** The newest revision that was sent, or has its time set. */
  let planned = 0;
  /** True when there is nothing more to send for now, or no point in trying again by itself. */
  async function save(): Promise<boolean> {
    refresh();
    while (waiting()) {
      const { text, rev, seen } = current;
      sending = planned = rev;
      try {
        const stored = await api.saveDraft(checkId, { body: text, rev, base: seen.rev, writer: deviceId(storage) });
        receive(stored, text);
        if (stored.text === text) return true; // what was typed meanwhile has its own timer
      } catch (error) {
        if (state.done) return true;
        const reason = reasonOf(error);
        if (reason === "finished") {
          // Another tab or device has submitted.
          close();
          return true;
        }
        if (!waiting()) return true;
        update({ notice: reason });
        return reason === "other-account" || reason === "missing" || reason === "locked" || reason === "rejected";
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
  function sendAfterPause() {
    planned = current.rev;
    clearTimeout(timer);
    timer = setTimeout(saves.run, PAUSE_MS);
  }
  /** Takes over what another tab has typed since, and sends it once that tab pauses: it may be gone by then. */
  function follow() {
    refresh();
    if (waiting() && current.rev > planned) sendAfterPause();
  }
  /** The page may be gone in a moment, so the newest text doesn't wait for a save that is on its way. */
  function leave() {
    refresh();
    flush();
    if (waiting() && sending !== current.rev) void save();
  }

  /** The learner is back at the page: sends what is unsent, and shows what another device has written since. */
  async function look() {
    if (state.done || state.submitting) return;
    refresh();
    if (waiting()) return flush();
    try {
      receive(await api.loadDraft(checkId));
    } catch (error) {
      // Any other reason can wait until there is something to send.
      if (reasonOf(error) === "finished" && !state.done) close();
    }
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
      receive(saved);
      saves.start();
      // The browser may have kept this page from before: then the server may have more by now.
      if (saved.rev < current.seen.rev) void look();
      else flush();
    },
    stop() {
      leave();
      saves.stop();
    },
    /** The text is gone from the device, and nothing more of it is sent. */
    forget: close,
    refresh,
    follow,
    leave,
    look: () => void look(),
    change(typed: string) {
      // The server would refuse what it can't keep, and with it all that is written after it.
      const text = storable(typed);
      if (state.done || state.submitting || text === state.text) return;
      refresh();
      keep({ text, rev: current.rev + 1, startedAt: current.startedAt ?? Date.now() });
      update({ submitNotice: null });
      sendAfterPause();
    },
    /** Keeps the text here or the other device's, as a change to both. */
    choose(choice: "mine" | "other") {
      refresh();
      const { other } = state;
      if (!other || state.done || state.submitting) return;
      const rev = Math.max(current.rev, other.rev) + 1;
      keep({ text: choice === "mine" ? current.text : other.text, rev, seen: other });
      update({ submitNotice: null });
      flush();
    },
    /**
     * Hands in the text on the screen, for good, unless the server has a newer one from another device: then the learner
     * chooses first. When it fails, the text stays here and can be changed or handed in again.
     */
    async submit(): Promise<void> {
      if (state.done || state.submitting || state.other) return;
      clearTimeout(timer);
      update({ submitting: true, submitNotice: null });
      try {
        receive(await api.loadDraft(checkId));
        if (state.done) return;
        if (state.other) return update({ submitting: false });
        await api.submitWriting?.(checkId, state.text);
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
