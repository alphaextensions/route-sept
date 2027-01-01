import type { Step } from "@/content/course/steps";
import type { ExaminerScript } from "@/lib/exam/examiner";
import { withExtra, type ExtraTime } from "@/lib/exam/extra-time";

type Task = Pick<Extract<Step, { type: "speak" }>, "seconds" | "prepSeconds" | "questions" | "replies" | "interruptions">;

/**
 * The times of a speaking task, with the extra time that the learner has asked for, and the script of an examiner who replies or cuts in.
 * Keep it: a new object would start the examiner anew.
 */
export const speakingTime = ({ seconds, prepSeconds, questions, replies, interruptions }: Task, extra: ExtraTime) => ({
  seconds: withExtra(seconds, extra),
  prepSeconds: withExtra(prepSeconds, extra),
  questions: questions?.map(({ text, seconds }) => ({ text, seconds: withExtra(seconds, extra) })),
  script: (replies
    ? { kind: "replies", replies }
    : interruptions
      ? { kind: "interruptions", cues: interruptions.map(({ text, at }) => ({ text, at: withExtra(at, extra) })) }
      : undefined) as ExaminerScript | undefined,
});
