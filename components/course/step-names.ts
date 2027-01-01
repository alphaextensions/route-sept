import type { Step } from "@/content/course/steps";

/** What kind of step this is, in the learner's words. */
export const stepNames: Record<Step["type"], string> = {
  explain: "How it works",
  tip: "Tip",
  choice: "Choose the answer",
  gap: "Fill the gap",
  order: "Put it in order",
  match: "Match",
  dictation: "Dictation",
  listen: "Listening",
  read: "Reading",
  write: "Writing",
  speak: "Speaking",
};

/** What a marked step asks, for a list of steps. */
export const stepText = (step: Step) => ("question" in step ? step.question : "prompt" in step ? step.prompt : step.title);
