import type { AnswerInput, AttemptView } from "@/lib/attempts/types";
import { answersKey, createAnswerQueue } from "./answer-queue";
import { ApiError, type AttemptApi, type FailureReason } from "./api";
import { readObject, type KeyValue } from "./learner-storage";
import { createRetrier } from "./retrier";

export type FinishReason = "done" | "time";
export type SessionState = {
  index: number;
  /** Chosen option position per question. */
  answers: Record<string, number | null>;
  /** Questions whose recording started, and so can't start again. The question shows once it is "played" or "failed". */
  heard: Record<string, "playing" | "played" | "failed">;
  transcripts: Record<string, string>;
  /** Why the server doesn't have everything yet; null when nothing is wrong. */
  notice: Exclude<FailureReason, "finished"> | null;
  finishing: FinishReason | null;
  /** The server has closed the attempt and there is a result. */
  finished: boolean;
};

/** Kept on the device, so that a reload without the server's knowledge changes nothing. */
type Progress = {
  index?: number;
  heard?: Record<string, { failed: boolean; sent: boolean }>;
  finishing?: FinishReason;
};

/** The key that holds the id of the learner's running attempt. */
export const ATTEMPT_KEY = "attempt";
const progressKey = (id: string) => `progress:${id}`;

/** Removes a finished attempt from the device. */
export function forgetAttempt(storage: KeyValue, id: string) {
  [ATTEMPT_KEY, answersKey(id), progressKey(id)].forEach((key) => storage.removeItem(key));
}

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
  const stored: Progress = readObject(storage, progressKey(view.id));
  const queue = createAnswerQueue(view.id, storage, save);

  /** The larger of the server's revision and the one on this device: the server ignores anything lower. */
  const newest = ({ id, position, rev }: AttemptView["questions"][number]) => {
    const local = queue.latest(id);
    return local && local.rev > rev ? local : { position, rev };
  };

  const progress = {
    index: Math.max(view.currentIndex, stored.index ?? 0),
    heard: {
      ...Object.fromEntries(view.questions.flatMap(({ id, heard }) => (heard ? [[id, { failed: false, sent: true }]] : []))),
      ...stored.heard,
    } as NonNullable<Progress["heard"]>,
    finishing: stored.finishing ?? null,
  };
  let savedIndex = view.currentIndex;
  let state: SessionState = {
    index: progress.index,
    answers: Object.fromEntries(view.questions.map((question) => [question.id, newest(question).position])),
    heard: Object.fromEntries(Object.entries(progress.heard).map(([id, { failed }]) => [id, failed ? "failed" : "played"])),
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
  function keep(changes: Partial<typeof progress>) {
    Object.assign(progress, changes);
    storage.setItem(progressKey(view.id), JSON.stringify(progress));
  }

  /** Records why a request failed. True when there is no point in trying again by itself. */
  function failed(error: unknown): boolean {
    const reason = error instanceof ApiError ? error.reason : "unreachable";
    if (reason === "finished") {
      close();
      return true;
    }
    update({ notice: reason });
    return reason === "missing";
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
    savedIndex = index;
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
        // It may have broken off meanwhile; then the run that `spend` asked for sends that.
        if (progress.heard[id].failed !== failed) continue;
        keep({ heard: { ...progress.heard, [id]: { failed, sent: true } } });
        update({ notice: null, ...(transcript !== undefined && { transcripts: { ...state.transcripts, [id]: transcript } }) });
      }
      return true;
    } catch (error) {
      return failed(error);
    }
  });

  const finishes = createRetrier(async () => {
    try {
      await api.finish(view.id, queue.pending());
      close();
      return true;
    } catch (error) {
      return failed(error);
    }
  });

  function finish(reason: FinishReason) {
    if (progress.finishing) return;
    keep({ finishing: reason });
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
    if (progress.finishing) return false;
    if (now() >= deadline) {
      finish("time");
      return false;
    }
    return ["played", "failed"].includes(state.heard[current().id]);
  }

  /** From here on the current recording never starts again, even after a reload. */
  function spend(outcome: "playing" | "failed") {
    if (progress.finishing) return;
    const { id } = current();
    keep({ heard: { ...progress.heard, [id]: { failed: outcome === "failed", sent: false } } });
    update({ heard: { ...state.heard, [id]: outcome } });
    heards.run();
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
    /** Does nothing unless the current recording is playing. */
    recordingEnded() {
      const { id } = current();
      if (state.heard[id] === "playing") update({ heard: { ...state.heard, [id]: "played" } });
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
      update({ index: progress.index });
      saves.run();
    },
    finish,
  };
}
export type AttemptSession = ReturnType<typeof createAttemptSession>;
