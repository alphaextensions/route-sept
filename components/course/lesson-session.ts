import { ApiError } from "@/components/test-runner/api";
import type { Notice } from "@/components/test-runner/attempt-session";
import { readObject, type KeyValue } from "@/components/test-runner/learner-storage";
import { createRetrier } from "@/components/test-runner/retrier";
import type { Answers, Progress, StepInput } from "@/lib/course/progress";
import { betterResult, rightFirstTime, type Result } from "@/lib/course/result";
import { MAX_TRIES } from "@/lib/course/limits";
import { lessonKey } from "./outbox";

type Answer = Answers[string];
export type LessonState = {
  /** The device has been read. Before that, the state is what the server knew, and a press would be lost. */
  started: boolean;
  /** The step on the screen; the number of steps at the end of the lesson. */
  position: number;
  /** The furthest step of this run. */
  step: number;
  run: number;
  answers: Answers;
  /** In a listening paper: the questions whose recording was read as text in this run. */
  asText: string[];
  /** Typed steps where the learner had one free try to correct the accents, in this run. Kept on this device only. */
  slips: string[];
  /** Every step of this run was passed. */
  done: boolean;
  /** This run's result. */
  result: Result;
  /** The best run's result, this one included. Null before the lesson was done once. */
  best: Result | null;
  /** The server doesn't have everything yet. */
  unsaved: boolean;
  /** Why not; null when nothing is wrong. */
  notice: Notice | null;
  restarting: boolean;
  /** Why the lesson couldn't be started again. */
  restartNotice: Notice | null;
  /** The learner has started this lesson again on another device, so this page moved to that run. */
  startedElsewhere: boolean;
};

export type SessionApi = {
  /** Both return the learner's progress as the server has it then. */
  save: (input: StepInput) => Promise<Progress>;
  restart: (run: number) => Promise<Progress>;
};

/** Right before wrong, then right in fewer tries, then wrong in more. As in the database, so the order of saves doesn't matter. */
function better(one: Answer | undefined, two: Answer): Answer {
  if (!one || one.right !== two.right) return one?.right ? one : two;
  return one.right === one.tries <= two.tries ? one : two;
}
export function mergeAnswers(one: Answers, two: Answers): Answers {
  const all = { ...one };
  for (const [id, answer] of Object.entries(two)) all[id] = better(all[id], answer);
  return all;
}

/** Whether `extra`, of the same run, holds something that `base` doesn't. */
const adds = (base: StepInput, extra: StepInput) =>
  extra.step > base.step ||
  (extra.done && !base.done) ||
  !!extra.asText?.some((id) => !base.asText?.includes(id)) ||
  Object.entries(extra.answers).some(([id, answer]) => {
    const kept = better(base.answers[id], answer);
    return kept.right !== base.answers[id]?.right || kept.tries !== base.answers[id].tries;
  });
const merge = (one: StepInput, two: StepInput): StepInput => ({
  run: one.run,
  step: Math.max(one.step, two.step),
  answers: mergeAnswers(one.answers, two.answers),
  done: one.done || two.done,
  ...((one.asText || two.asText) && { asText: [...new Set([...(one.asText ?? []), ...(two.asText ?? [])])] }),
});

const reasonOf = (error: unknown): Notice =>
  error instanceof ApiError && error.reason !== "finished" ? error.reason : "unreachable";

/**
 * One learner's way through one lesson. Everything is kept on the device first, then sent in the background until the
 * server has it. `steps` is their number; `saved` is what the server had when it made the page. Until `start`, the state
 * comes from `saved` alone, as on the server.
 */
export function createLessonSession({
  lessonId,
  steps,
  markedIds,
  taskIds = [],
  saved,
  storage,
  api,
  oneSitting = false,
}: {
  lessonId: string;
  steps: number;
  markedIds: string[];
  /** The writing and speaking steps. */
  taskIds?: string[];
  saved: Progress | null;
  storage: KeyValue;
  api: SessionApi;
  /** A paper of a mock exam: once the server has its result, no answers of another device are added to it. */
  oneSitting?: boolean;
}) {
  const key = lessonKey(lessonId);
  /** The server drops answers to other steps, so they would never count as sent. */
  const known = (answers: Answers): Answers =>
    Object.fromEntries([...markedIds, ...taskIds].filter((id) => Object.hasOwn(answers, id)).map((id) => [id, answers[id]]));
  /** Nothing at all when there are none, as in what was saved before this was noted. */
  const knownTexts = (ids?: string[]): Pick<StepInput, "asText"> => {
    const asText = Array.isArray(ids) ? ids.filter((id) => markedIds.includes(id)) : [];
    return asText.length ? { asText } : {};
  };
  const inputOf = ({ run, step, answers, runMarked, asText }: Progress): StepInput => ({ run, step, answers: known(answers), done: runMarked !== null, ...knownTexts(asText) });
  const bestOf = ({ firstRight, marked }: Progress): Result | null => (firstRight !== null && marked !== null ? { firstRight, marked } : null);

  let current: StepInput = saved ? inputOf(saved) : { run: 1, step: 0, answers: {}, done: false };
  let best = saved && bestOf(saved);
  /** What is on the device but not known to be on the server. */
  let unsaved = false;
  let slips: string[] = [];

  /** The lesson may have changed since: `step` can be past its end, and a finished one can have more steps now. */
  const place = () => (current.done ? steps : Math.min(current.step, steps - 1));
  function view() {
    const result = rightFirstTime(markedIds, current.answers);
    const { run, step, answers, done } = current;
    return { run, step, answers, asText: current.asText ?? [], slips, done, result, best: done ? betterResult(best, result) : best, unsaved };
  }
  let state: LessonState = {
    ...view(), started: false, position: place(), notice: null, restarting: false, restartNotice: null, startedElsewhere: false,
  };
  const listeners = new Set<() => void>();
  function update(changes: Partial<LessonState> = {}) {
    state = { ...state, ...view(), ...changes };
    listeners.forEach((listener) => listener());
  }

  type Stored = StepInput & { unsaved: boolean; slips: string[] };
  function read(): Stored | null {
    const { run, step, answers, done, asText, unsaved, slips } = readObject(storage, key) as Partial<Stored>;
    if (typeof run !== "number" || typeof step !== "number" || !answers) return null;
    return { run, step, answers: known(answers), done: !!done, ...knownTexts(asText), unsaved: !!unsaved, slips: Array.isArray(slips) ? slips : [] };
  }
  const store = () => storage.setItem(key, JSON.stringify({ ...current, unsaved, slips }));

  /** Takes over what this browser has stored: from before, or from another tab. */
  function refresh() {
    const stored = read();
    if (!stored || stored.run < current.run) return;
    const { unsaved: waits, slips: theirs, ...input } = stored;
    if (stored.run > current.run) {
      current = input;
      unsaved = waits;
      slips = theirs;
      return update({ position: place() });
    }
    /** Another tab has sent all that is here. */
    const sent = unsaved && !waits && !adds(input, current);
    const slipped = theirs.some((id) => !slips.includes(id));
    if (!sent && !slipped && !adds(current, input)) return;
    current = merge(current, input);
    slips = [...new Set([...slips, ...theirs])];
    unsaved = !sent && (unsaved || waits);
    update(sent ? { notice: null } : {});
  }
  function change(changes: Partial<StepInput>, shown: Partial<LessonState> = {}) {
    refresh();
    const next = merge(current, { ...current, ...changes });
    if (adds(current, next)) {
      current = next;
      unsaved = true;
      store();
    }
    update(shown);
    if (unsaved) saves.run();
  }

  /** `sent`: what this is the answer to. */
  function receive(progress: Progress, sent?: StepInput) {
    refresh();
    best = bestOf(progress) ?? best;
    const theirs = inputOf(progress);
    if (theirs.run < current.run) return update();
    if (theirs.run > current.run) {
      current = theirs;
      unsaved = false;
      slips = [];
      store();
      return update({ position: place(), notice: null, startedElsewhere: !!sent });
    }
    if (oneSitting && theirs.done) {
      current = theirs;
      unsaved = false;
    } else {
      if (sent) unsaved = adds(sent, current);
      current = merge(current, theirs);
    }
    store();
    update({ notice: null });
  }

  /** True when there is nothing more to send, or no point in trying again by itself. */
  async function save(): Promise<boolean> {
    refresh();
    while (unsaved) {
      const sent = current;
      try {
        receive(await api.save(sent), sent);
      } catch (error) {
        const reason = reasonOf(error);
        update({ notice: reason });
        return reason === "other-account" || reason === "missing" || reason === "locked" || reason === "rejected";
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
    start() {
      const stored = read();
      if (oneSitting && current.done && stored?.run === current.run) store();
      else if (stored && stored.run === current.run) {
        // Only what the server lacked when it made the page still has to be sent.
        unsaved = adds(current, stored);
        current = merge(current, stored);
        slips = stored.slips;
      } else if (stored && stored.run > current.run) {
        // The browser brought back a page from before this run.
        const { unsaved: waits, slips: theirs, ...input } = stored;
        current = input;
        unsaved = waits;
        slips = theirs;
      }
      update({ started: true, position: place() });
      saves.start();
      if (unsaved) saves.run();
    },
    stop: saves.stop,
    /** Another tab has stored something, or the learner is back. That tab may be gone, so this one sends what is left. */
    refresh() {
      refresh();
      if (unsaved) saves.run();
    },
    /** The first try counts, and once a step is right, practising it again changes nothing. */
    answer(stepId: string, right: boolean) {
      refresh();
      const before = current.answers[stepId];
      if (before?.right) return;
      change({ answers: { [stepId]: { right, tries: Math.min((before?.tries ?? 0) + 1, MAX_TRIES) } } });
    },
    /** A writing or speaking task was done, or skipped for now. Doing it later puts that right; skipping it later changes nothing. */
    task(stepId: string, did: boolean) {
      if (!did && current.answers[stepId]) return;
      this.answer(stepId, did);
    },
    /** Ends a paper of a mock exam: all its answers come at once, because nothing is marked before. `asText`: the recordings that were read. */
    finish(answers: Answers, asText?: string[]) {
      change({ answers: known(answers), ...knownTexts(asText), step: steps, done: true }, { position: steps });
    },
    /** The first time that only the accents of a typed answer are wrong: it isn't recorded, and can be corrected. */
    slip(stepId: string) {
      refresh();
      if (slips.includes(stepId)) return;
      slips = [...slips, stepId];
      store();
      update();
    },
    next() {
      // The learner came here for a text of an earlier run, and hasn't reached this step in this one.
      if (state.position > current.step) return update({ position: place(), startedElsewhere: false });
      const position = Math.min(state.position + 1, steps);
      change({ step: position, done: position === steps }, { position, startedElsewhere: false });
    },
    /** To a step the learner has been at, in this run or an earlier one. */
    goTo(position: number) {
      update({ position, startedElsewhere: false });
    },
    /** Starts a new run of the lesson. It needs the server, which keeps the best result. */
    async restart() {
      if (state.restarting) return;
      update({ restarting: true, restartNotice: null });
      try {
        // A run that ended offline counts too.
        refresh();
        if (unsaved) receive(await api.save(current), current);
        // Another device may have started the next run already.
        if (current.done) receive(await api.restart(current.run));
        update({ restarting: false });
      } catch (error) {
        update({ restarting: false, restartNotice: reasonOf(error) });
      }
    },
  };
}
export type LessonSession = ReturnType<typeof createLessonSession>;
