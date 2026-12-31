import { createDraft, isUnsent } from "@/components/check/draft";
import type { CheckApi } from "@/components/check/api";
import { ApiError } from "@/components/test-runner/api";
import type { Notice } from "@/components/test-runner/attempt-session";
import { readObject, type LearnerStorage } from "@/components/test-runner/learner-storage";
import { createRetrier } from "@/components/test-runner/retrier";
import type { SessionApi } from "./lesson-session";

export const lessonKey = (lesson: string) => `lesson:${lesson}`;
export const workKey = (lesson: string, step: string) => `work:${lesson}:${step}`;

export const reviewKey = (card: string) => `review:${card}`;
/** An answer to a phrase of the review. `day`: the learner's when they gave it. `due`: the phrase's then. Both YYYY-MM-DD. */
export type ReviewAnswer = { remembered: boolean; day: string; due: string };
/** Whether this device holds an answer to the phrase that the server doesn't have yet. */
export const isAnswered = (storage: LearnerStorage, { id, due }: { id: string; due: string }) =>
  (readObject(storage, reviewKey(id)) as Partial<ReviewAnswer>).due === due;

type LessonApi = Pick<SessionApi, "save"> & Pick<CheckApi, "loadDraft" | "saveDraft">;
/** What the page has open and sends by itself. */
type Open = { lesson: string; step: string | null };
export type OutboxItem = {
  /** Null for an answer in the review. */
  lesson: string | null;
  /** The writing step whose text it is; null for answers. */
  step: string | null;
  /** Why it isn't sent yet; null while it is on its way. */
  notice: Notice | null;
  /** Another device has changed the text too, so the learner has to choose in the lesson. */
  conflict: boolean;
};
export type OutboxState = {
  /** The server lacks a text of any lesson, or answers of another lesson than the open one. */
  unsent: boolean;
  /** All of it, but for what the page has open. */
  items: OutboxItem[];
};
export const emptyOutbox: OutboxState = { unsent: false, items: [] };

/** What fails for one of these reasons fails for everything else too. */
const isForAll = (notice: Notice) => ["unreachable", "signed-out", "other-account"].includes(notice);
/** Trying again by itself would change nothing. */
const isFinal = (notice: Notice) => ["other-account", "missing", "locked", "rejected"].includes(notice);

/**
 * Sends what earlier visits to the course left on this device: texts and answers given without a connection. Every page of
 * the course runs one. `onSent`: answers have reached the server, so what the page shows of them is old. The review sends
 * all its answers this way.
 */
export function createOutbox({ storage, api, review, onSent }: {
  storage: LearnerStorage;
  api: (lesson: string) => LessonApi;
  review: (card: string, answer: ReviewAnswer) => Promise<unknown>;
  onSent?: () => void;
}) {
  let open: Open | null = null;
  let started = false;
  const drafts = new Map<string, ReturnType<typeof createDraft>>();
  /** Why the answers of a lesson weren't taken, by key. */
  const failures = new Map<string, Notice>();

  const isOpen = (lesson: string, step: string | null) => open?.lesson === lesson && (step === null || open.step === step);
  const texts = () =>
    storage.keys().flatMap((key) => {
      const [kind, lesson, step] = key.split(":");
      return kind === "work" && isUnsent(storage, key) ? [{ key, lesson, step }] : [];
    });
  const answers = () =>
    storage.keys().flatMap((key): { key: string; lesson: string | null }[] => {
      const [kind, lesson] = key.split(":");
      if (kind === "review") return [{ key, lesson: null }];
      const waits = kind === "lesson" && !isOpen(lesson, null) && (readObject(storage, key) as { unsaved?: boolean }).unsaved;
      return waits ? [{ key, lesson }] : [];
    });

  let state = emptyOutbox;
  const listeners = new Set<() => void>();
  function update() {
    const [allTexts, allAnswers] = [texts(), answers()];
    state = {
      unsent: allTexts.length + allAnswers.length > 0,
      items: [
        ...allTexts
          .filter(({ lesson, step }) => !isOpen(lesson, step))
          .map(({ key, lesson, step }) => {
            const { notice = null, other = null } = drafts.get(key)?.getState() ?? {};
            return { lesson, step, notice, conflict: !!other };
          }),
        ...allAnswers.map(({ key, lesson }) => ({ lesson, step: null, notice: failures.get(key) ?? null, conflict: false })),
      ],
    };
    listeners.forEach((listener) => listener());
  }

  async function sendAnswers(key: string, lesson: string): Promise<void> {
    const { run, step, answers, done } = readObject(storage, key) as Parameters<LessonApi["save"]>[0];
    const sent = storage.getItem(key);
    await api(lesson).save({ run, step, answers, done });
    failures.delete(key);
    // Another tab may have added to it meanwhile. That is sent next.
    if (storage.getItem(key) === sent) storage.setItem(key, JSON.stringify({ ...readObject(storage, key), unsaved: false }));
  }
  async function sendReview(key: string): Promise<void> {
    const sent = storage.getItem(key);
    const { remembered, day, due } = readObject(storage, key) as Partial<ReviewAnswer>;
    try {
      if (typeof remembered === "boolean" && day && due) await review(key.split(":")[1], { remembered, day, due });
    } catch (error) {
      // The phrase is gone, and its answer with it.
      if (!(error instanceof ApiError && error.reason === "missing")) throw error;
    }
    failures.delete(key);
    if (storage.getItem(key) === sent) storage.removeItem(key);
  }
  const saves = createRetrier(async () => {
    let sentAny = false;
    const tried = new Set<string>();
    for (;;) {
      const next = answers().find(({ key }) => !tried.has(key) && !(failures.has(key) && isFinal(failures.get(key)!)));
      if (!next) break;
      try {
        await (next.lesson === null ? sendReview(next.key) : sendAnswers(next.key, next.lesson));
        sentAny = true;
      } catch (error) {
        const notice = error instanceof ApiError && error.reason !== "finished" ? error.reason : "unreachable";
        tried.add(next.key);
        failures.set(next.key, notice);
        if (isForAll(notice)) break;
      }
    }
    update();
    if (sentAny) onSent?.();
    return tried.size === 0 || [...tried].every((key) => isFinal(failures.get(key)!));
  });

  /** Takes up what is new on the device. `now`: what the page has open from here on. */
  function look(now?: Open) {
    if (now) open = now;
    if (!started) return;
    for (const { key, lesson, step } of texts()) {
      if (isOpen(lesson, step) || drafts.has(key)) continue;
      const draft = createDraft({ checkId: step, saved: { text: "", rev: 0, writer: null }, storage, api: api(lesson), key });
      drafts.set(key, draft);
      draft.subscribe(update);
      draft.start();
    }
    for (const [key, draft] of drafts) {
      const [, lesson, step] = key.split(":");
      if (!isOpen(lesson, step) && isUnsent(storage, key)) continue;
      drafts.delete(key);
      draft.stop();
    }
    if (answers().length) saves.run();
    update();
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start(now?: Open) {
      started = true;
      saves.start();
      look(now);
    },
    stop() {
      started = false;
      saves.stop();
      drafts.forEach((draft) => draft.stop());
      drafts.clear();
    },
    look,
  };
}
export type Outbox = ReturnType<typeof createOutbox>;
