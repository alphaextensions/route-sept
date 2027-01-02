import { readObject, type KeyValue } from "@/components/test-runner/learner-storage";
import type { Answers } from "@/lib/course/progress";
import type { ExtraTime } from "@/lib/exam/extra-time";

/** One sitting of a paper. It is kept on this device only: the server gets the answers when the paper ends. */
export type PaperRun = {
  /** Of the progress that it will end. */
  run: number;
  /** By this device's clock. Null in speaking, where each task has a clock of its own. */
  endsAt: number | null;
  extra: ExtraTime;
  /** The question or task on the screen. */
  position: number;
  /** By question: the chosen option's place in the file, where the first one is right. */
  choices: Record<string, number>;
  /** The recordings that were played. Each one plays once. */
  played: string[];
  /** The recordings whose text was shown, by question: without a French voice, or after the sound failed. Hearing one later doesn't change that. */
  asText: string[];
  /** It came to its end on this device. */
  ended: boolean;
  /** Because the time ran out. */
  timeUp: boolean;
};

const key = (paper: string) => `mock:${paper}`;

export function createPaperRun({ paper, steps, storage, now = Date.now }: {
  paper: string;
  /** Their number. */
  steps: number;
  storage: KeyValue;
  now?: () => number;
}) {
  function read(): PaperRun | null {
    const { run, endsAt = null, extra = null, position, choices, played, asText, ended, timeUp } = readObject(storage, key(paper)) as Partial<PaperRun>;
    if (typeof run !== "number" || typeof position !== "number" || !choices || !Array.isArray(played)) return null;
    // The paper may have changed since.
    return { run, endsAt, extra, position: Math.max(0, Math.min(position, steps - 1)), choices, played, asText: Array.isArray(asText) ? asText : [], ended: !!ended, timeUp: !!timeUp };
  }
  let state: PaperRun | null = null;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());
  function change(changes: Partial<PaperRun>) {
    if (!state) return;
    state = { ...state, ...changes };
    storage.setItem(key(paper), JSON.stringify(state));
    tell();
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Takes over what this device holds: from before a reload, or from another tab. */
    refresh() {
      state = read();
      tell();
    },
    /** `seconds`: the time for the paper; null when its tasks have their own. */
    begin(run: number, seconds: number | null, extra: ExtraTime) {
      state = { run, endsAt: seconds === null ? null : now() + seconds * 1000, extra, position: 0, choices: {}, played: [], asText: [], ended: false, timeUp: false };
      change({});
    },
    choose: (step: string, option: number) => change({ choices: { ...state?.choices, [step]: option } }),
    goTo: (position: number) => change({ position: Math.max(0, Math.min(position, steps - 1)) }),
    /** From the press on: a reload doesn't give the recording back. */
    play: (step: string) => change({ played: [...new Set([...(state?.played ?? []), step])] }),
    /** The sound failed, so it wasn't heard. */
    giveBack: (step: string) => change({ played: state?.played.filter((other) => other !== step) }),
    showText: (step: string) => change({ asText: [...new Set([...(state?.asText ?? []), step])] }),
    end: (timeUp: boolean) => change({ ended: true, timeUp }),
    isOver: () => state?.endsAt != null && now() >= state.endsAt,
  };
}
export type PaperSitting = ReturnType<typeof createPaperRun>;

/** What the learner chose, as answers. A question without one has none, and counts as wrong. */
export const answersOf = (steps: { id: string }[], choices: PaperRun["choices"]): Answers =>
  Object.fromEntries(steps.flatMap(({ id }) => (Object.hasOwn(choices, id) ? [[id, { right: choices[id] === 0, tries: 1 }]] : [])));

/**
 * Whether the result that the server holds is of this device's sitting. Two devices can sit the same paper; the first one to end counts.
 * Texts say nothing of it, so in writing any sitting that ended here will do.
 */
export const isResultOf = (sitting: PaperRun, steps: { id: string; type: string }[], answers: Answers) => {
  const own = answersOf(steps, sitting.choices);
  return sitting.ended && steps.every(({ id, type }) => type === "write" || own[id]?.right === answers[id]?.right);
};
