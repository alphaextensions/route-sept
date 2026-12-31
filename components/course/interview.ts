import type { Outcome } from "./speak-text";

export type ExaminerQuestion = { text: string; seconds: number };
/** `until`: when the time to answer ends, on the clock of `performance.now()`. Null while the question is being asked. */
export type InterviewState = { index: number; until: number | null; silent: boolean };

/** Without a voice the question is there to read, for about as long as it would take to say. */
export const readingSeconds = (text: string) => Math.max(3, Math.ceil(text.split(/\s+/).length * 0.4));

/**
 * The examiner's questions, one after the other: each is asked aloud, then the learner has its seconds to answer.
 * `ask` reads a question aloud. `onEnd`: the time for the last one is up.
 */
export function createInterview({ questions, ask, onChange, onEnd }: {
  questions: ExaminerQuestion[];
  ask: (text: string) => Promise<Outcome>;
  onChange: (state: InterviewState) => void;
  onEnd: () => void;
}) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = (seconds: number) =>
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, seconds * 1000);
    });
  async function run() {
    /** The voice failed once, so the others are only shown too. */
    let silent = false;
    for (const [index, { text, seconds }] of questions.entries()) {
      onChange({ index, until: null, silent });
      if (!silent) silent = (await ask(text)) === "failed";
      if (stopped) return;
      if (silent) {
        onChange({ index, until: null, silent });
        await wait(readingSeconds(text));
        if (stopped) return;
      }
      onChange({ index, until: performance.now() + seconds * 1000, silent });
      await wait(seconds);
      if (stopped) return;
    }
    onEnd();
  }
  return {
    start: () => void run(),
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
