import type { Step } from "@/content/course/steps";
import { withExtra, type ExtraTime } from "@/lib/exam/extra-time";

/** The times of a speaking task, with the extra time that the learner has asked for. Keep it: a new object would start the examiner anew. */
export const speakingTime = ({ seconds, prepSeconds, questions }: Pick<Extract<Step, { type: "speak" }>, "seconds" | "prepSeconds" | "questions">, extra: ExtraTime) => ({
  seconds: withExtra(seconds, extra),
  prepSeconds: withExtra(prepSeconds, extra),
  questions: questions?.map(({ text, seconds }) => ({ text, seconds: withExtra(seconds, extra) })),
});
