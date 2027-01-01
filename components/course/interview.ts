import type { Outcome } from "./speak-text";

export type ExaminerQuestion = { text: string; seconds: number };
/** `until`: when the time to answer ends, on the clock of `performance.now()`. Null while the question is being asked. */
export type InterviewState = { index: number; until: number | null; silent: boolean };

/** Without a voice the question is there to read, for about as long as it would take to say. */
export const readingSeconds = (text: string) => Math.max(3, Math.ceil(text.split(/\s+/).length * 0.4));

/** "90 seconds", "5 minutes 30", as the exam says it. */
export function timeText(seconds: number): string {
  if (seconds <= 90) return `${seconds} seconds`;
  const rest = seconds % 60;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}${rest ? ` ${rest}` : ""}`;
}
/** "15 seconds", or "15 to 25 seconds". */
function eachTime(questions: ExaminerQuestion[]): string {
  const all = questions.map(({ seconds }) => seconds);
  const [least, most] = [Math.min(...all), Math.max(...all)];
  return `${least === most ? "" : `${least} to `}${most} seconds`;
}
/** All of it, to the nearest 10 seconds: the time to answer, and on top of that the time in which the examiner speaks. */
export const totalSeconds = (questions: ExaminerQuestion[]) =>
  Math.round(questions.reduce((sum, { text, seconds }) => sum + readingSeconds(text) + seconds, 0) / 10) * 10;

/** For a task 2 with the situation only: the learner asks, and nobody replies. */
export const NO_REPLIES = "This page can’t answer you. After each question, pause and imagine the reply, then go on.";

/**
 * What the page says about the interview. `replies`: in task 2 the learner asks, so what the examiner says are replies, and the time
 * after each one is for the next question.
 */
export function interviewWords(questions: ExaminerQuestion[], replies: boolean) {
  const [count, each, total] = [questions.length, eachTime(questions), timeText(totalSeconds(questions))];
  return {
    intro: replies
      ? `You ask the questions, and the examiner replies ${count} times. After each reply you have ${each} to react and ask your next question. Then the next reply comes. It takes about ${total} in all, with the time in which the examiner speaks.`
      : `The examiner asks ${count} questions, one after the other. After each one you have ${each} to answer. Then the next one comes. It takes about ${total} in all, with the time in which the examiner speaks.`,
    place: (index: number) => `${replies ? "Reply" : "Question"} ${index + 1} of ${count}`,
    listen: replies ? "Listen to the reply" : "Listen to the question",
    read: replies ? "Read the reply" : "Read the question",
    turn: replies ? "Your turn: react and ask" : "Your turn: answer",
    end: replies ? "That was the last reply. " : "That was the last question. ",
  };
}

/**
 * The examiner's questions or replies, one after the other: each is asked aloud, then the learner has its seconds to answer.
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
