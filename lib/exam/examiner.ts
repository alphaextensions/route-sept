/** The examiner of a speaking task: lines written in advance, said at set moments. Nothing listens to the learner. */

/** `at`: the second of the task's clock at which the examiner says it. */
export type Cue = { at: number; text: string };
/** `cues` come by themselves. `replies` come one at a time, each after a question of the learner's. */
export type ExaminerScript = { kind: "questions" | "interruptions"; cues: Cue[] } | { kind: "replies"; replies: string[] };

/** What the examiner goes on with when the written replies have run out. They fit almost any question, and leave the learner to ask on. */
export const SPARE_REPLIES = ["Ça dépend.", "Oui, en général.", "Pas toujours."];

/** An interview on one clock: each question gets its share of the whole time, and the first comes at once. */
export function interviewCues(questions: { text: string; seconds: number }[], total: number): Cue[] {
  const all = questions.reduce((sum, { seconds }) => sum + seconds, 0);
  let before = 0;
  return questions.map(({ text, seconds }) => {
    const at = Math.round((total * before) / all);
    before += seconds;
    return { at, text };
  });
}

/** Which cue is the latest to have come, or -1. After a gap, such as a tab that slept, the ones in between are passed over. */
export const cueAt = (cues: Cue[], elapsed: number) => cues.findLastIndex(({ at }) => at <= elapsed);

/** The reply to the learner's question number `index`, from 0. */
export const replyTo = (replies: string[], index: number) => replies[index] ?? SPARE_REPLIES[(index - replies.length) % SPARE_REPLIES.length];

/** What the page says before the task. */
export function scriptIntro(script: ExaminerScript): string {
  if (script.kind === "replies") {
    return "You ask the questions. After each one, press “I’ve asked my question” and the examiner replies in a few words. The replies were written in advance, so one may not fit your question: react to it and ask again.";
  }
  const count = script.cues.length;
  return script.kind === "questions"
    ? `The examiner asks ${count} questions in that time. When the next one comes, go on to it.`
    : `The examiner cuts in ${count} times with a question while your clock runs on. Answer it, then go back to your point.`;
}

/** What stands over the words of the examiner. */
export const scriptPlace = (script: ExaminerScript, index: number) =>
  script.kind === "replies" ? "The examiner replies" : script.kind === "questions" ? `Question ${index + 1} of ${script.cues.length}` : `The examiner cuts in: question ${index + 1} of ${script.cues.length}`;

/** Said after every task with an examiner. */
export const FOLLOWS_A_SCRIPT = "This examiner follows a script. It can’t hear you, and it doesn’t judge your answer.";
