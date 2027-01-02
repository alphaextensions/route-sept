import type { AnswerInput, AttemptView } from "@/lib/attempts/types";
import { answersKey, createAnswerQueue } from "./answer-queue";
import { ApiError, type AttemptApi, type FailureReason } from "./api";
import { readObject, type KeyValue } from "./learner-storage";
import { createRetrier } from "./retrier";

export type FinishReason = "done" | "time";
export type Notice = Exclude<FailureReason, "finished">;
export type SessionState = {
  index: number;
  /** Chosen option position per question. */
  answers: Record<string, number | null>;
  /** Questions whose recording started, and so can't start again. The question shows once it is "played" or "failed". Empty in reading. */
  heard: Record<string, "playing" | "played" | "failed">;
  transcripts: Record<string, string>;
  /** Why the server doesn't have everything yet; null when nothing is wrong. */
  notice: Notice | null;
  finishing: FinishReason | null;
  /** The server has closed the attempt and there is a result. */
  finished: boolean;
};

/** Kept on the device, so that a reload without the server's knowledge changes nothing. */
type Progress = {
  index: number;
  heard: Record<string, { failed: boolean; sent: boolean }>;
  finishing: FinishReason | null;
};

/** What two tabs know together. Every part only ever moves forward, so neither can undo the other. */
function merge(one: Progress, two: Partial<Progress>): Progress {
  const heard = { ...one.heard };
  for (const [id, entry] of Object.entries(two.heard ?? {})) {
    const failed = entry.failed || !!heard[id]?.failed;
    heard[id] = { failed, sent: [entry, heard[id]].some((known) => known?.failed === failed && known.sent) };
  }
  return { index: Math.max(one.index, two.index ?? 0), heard, finishing: one.finishing ?? two.finishing ?? null };
}

/** The key that holds the id of the learner's running attempt. */
export const ATTEMPT_KEY = "attempt";
const progressKey = (id: string) => `progress:${id}`;

/** Removes a finished attempt from the device. Another tab may have begun a new one, which stays. */
export function forgetAttempt(storage: KeyValue, id: string) {
  [answersKey(id), progressKey(id)].forEach((key) => storage.removeItem(key));
  if (storage.getItem(ATTEMPT_KEY) === id) storage.removeItem(ATTEMPT_KEY);
}

/** Whether the learner did anything in this attempt on this device. */
export const hasWork = (storage: KeyValue, id: string) =>
  [answersKey(id), progressKey(id)].some((key) => storage.getItem(key) !== null);

/** Whether this device may know more of the attempt than the server does. */
export const holdsAttempt = (storage: KeyValue, id: string) => storage.getItem(ATTEMPT_KEY) === id || hasWork(storage, id);

/**
 * One running test: what the learner did is stored on the device first, then sent in the background
 * until the server has it. `now` is server time in milliseconds.
 */
export function createAttemptSession({
  view,
  storage,
  api,
  now,
}: {
  view: AttemptView;
  storage: KeyValue;
  api: Pick<AttemptApi, "save" | "heard" | "finish">;
  now: () => number;
}) {
  const deadline = Date.parse(view.deadlineAt);
  const readProgress = (): Partial<Progress> => readObject(storage, progressKey(view.id));
  const queue = createAnswerQueue(view.id, storage, save);

  /** The larger of the server's revision and the one on this device: the server ignores anything lower. */
  const newest = ({ id, position, rev }: AttemptView["questions"][number]) => {
    const local = queue.latest(id);
    return local && local.rev > rev ? local : { position, rev };
  };

  let progress = merge(
    {
      index: view.currentIndex,
      heard: Object.fromEntries(view.questions.flatMap(({ id, heard }) => (heard ? [[id, { failed: false, sent: true }]] : []))),
      finishing: null,
    },
    readProgress(),
  );
  let savedIndex = view.currentIndex;
  let state: SessionState = {
    index: progress.index,
    answers: answersNow(),
    heard: heardNow({}),
    transcripts: {},
    notice: null,
    finishing: progress.finishing,
    finished: false,
  };

  const listeners = new Set<() => void>();
  function update(changes: Partial<SessionState>) {
    state = { ...state, ...changes };
    listeners.forEach((listener) => listener());
  }
  function answersNow(): SessionState["answers"] {
    return Object.fromEntries(view.questions.map((question) => [question.id, newest(question).position]));
  }
  /** `known`: only this tab knows that one of its own recordings is still playing. */
  function heardNow(known: SessionState["heard"]): SessionState["heard"] {
    return Object.fromEntries(
      Object.entries(progress.heard).map(([id, { failed }]) => [id, failed ? "failed" : known[id] === "playing" ? "playing" : "played"]),
    );
  }

  /** Takes over what another tab with this test has stored since. */
  function refresh() {
    if (state.finished) return;
    progress = merge(progress, readProgress());
    update({ index: progress.index, answers: answersNow(), heard: heardNow(state.heard) });
    if (progress.finishing && !state.finishing) beginFinishing(progress.finishing);
    // A recording that failed in the other tab needs its transcript here too.
    if (!state.finishing) heards.run();
  }
  /** Stores the changes, and sends any about recordings. */
  function keep(changes: Partial<Progress>) {
    if (state.finished) return;
    progress = merge(progress, changes);
    refresh();
    storage.setItem(progressKey(view.id), JSON.stringify(progress));
  }

  /** Records why a request failed. True when there is no point in trying again by itself. */
  function failed(error: unknown): boolean {
    if (state.finished) return true;
    const reason = error instanceof ApiError ? error.reason : "unreachable";
    if (reason === "finished") {
      close();
      return true;
    }
    update({ notice: reason });
    return reason === "other-account" || reason === "missing" || reason === "rejected";
  }

  function close() {
    stop();
    forgetAttempt(storage, view.id);
    update({ finished: true, notice: null });
  }

  let saveFailure: unknown;
  async function save(answers: AnswerInput[]) {
    const index = progress.index;
    try {
      await api.save(view.id, answers, index);
    } catch (error) {
      saveFailure = error;
      throw error;
    }
    savedIndex = Math.max(savedIndex, index);
    if (!state.finishing) update({ notice: null });
  }
  const saves = createRetrier(async () => {
    try {
      if (!(await queue.flush())) throw saveFailure;
      if (savedIndex < progress.index) await save([]);
      return true;
    } catch (error) {
      return failed(error);
    }
  });

  /** The current question's transcript is asked for again after a reload; earlier ones are done with. */
  const unsentHeard = () =>
    Object.entries(progress.heard).filter(
      ([id, { failed, sent }]) => !sent || (failed && !(id in state.transcripts) && id === view.questions[progress.index].id),
    );
  const heards = createRetrier(async () => {
    try {
      for (const [id, { failed }] of unsentHeard()) {
        const transcript = await api.heard(view.id, id, failed);
        // It may have broken off meanwhile; then the run that `keep` asked for sends that.
        if (state.finished || progress.heard[id].failed !== failed) continue;
        keep({ heard: { [id]: { failed, sent: true } } });
        update({ notice: null, ...(transcript !== undefined && { transcripts: { ...state.transcripts, [id]: transcript } }) });
      }
      return true;
    } catch (error) {
      return failed(error);
    }
  });

  const finishes = createRetrier(async () => {
    try {
      // Finishing stops the reports about recordings, so it says itself which ones failed.
      const failures = Object.keys(progress.heard).filter((id) => progress.heard[id].failed);
      await api.finish(view.id, queue.pending(), failures);
      close();
      return true;
    } catch (error) {
      return failed(error);
    }
  });

  function finish(reason: FinishReason) {
    if (state.finishing || state.finished) return;
    // This begins the finish, unless another tab already gave a reason.
    keep({ finishing: reason });
  }
  function beginFinishing(reason: FinishReason) {
    update({ finishing: reason });
    // Finishing sends the answers itself.
    saves.stop();
    heards.stop();
    finishes.run();
  }

  function stop() {
    [saves, heards, finishes].forEach((retrier) => retrier.stop());
  }

  const current = () => view.questions[progress.index];
  /** Whether the current question can still be answered. Ends the test when the time is up. */
  function open(): boolean {
    if (state.finishing || state.finished) return false;
    if (now() >= deadline) {
      finish("time");
      return false;
    }
    return view.paper === "R" || ["played", "failed"].includes(state.heard[current().id]);
  }

  /** From here on the current recording never starts again, even after a reload. */
  function spend(outcome: "playing" | "failed") {
    if (state.finishing || state.finished) return;
    const { id } = current();
    if (outcome === "playing") update({ heard: { ...state.heard, [id]: "playing" } });
    keep({ heard: { [id]: { failed: outcome === "failed", sent: false } } });
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start() {
      if (state.finished) return;
      finishes.start();
      if (progress.finishing) return finishes.run();
      saves.start();
      heards.start();
      if (now() >= deadline) return finish("time");
      saves.run();
      heards.run();
    },
    stop,
    recordingStarted: () => spend("playing"),
    recordingFailed: () => spend("failed"),
    /** Does nothing unless a recording is playing. */
    recordingEnded: () => update({ heard: heardNow({}) }),
    refresh,
    /** False when this question's recording was heard before, or the test went on, perhaps in another tab. */
    mayPlay(id: string): boolean {
      refresh();
      return !state.finishing && !state.finished && current().id === id && !(id in progress.heard);
    },
    answer(position: NonNullable<AnswerInput["position"]>) {
      if (!open()) return;
      const { id } = current();
      const last = newest(current());
      if (last.position === position) return;
      queue.push({ itemId: id, position, answeredAt: new Date(now()).toISOString(), rev: last.rev + 1 });
      update({ answers: { ...state.answers, [id]: position } });
      saves.run();
    },
    next() {
      if (!open()) return;
      if (progress.index === view.questions.length - 1) return finish("done");
      keep({ index: progress.index + 1 });
      saves.run();
    },
    finish,
    retryFinish: finishes.run,
    /** The server said elsewhere that the attempt is over. */
    close,
  };
}
export type AttemptSession = ReturnType<typeof createAttemptSession>;
