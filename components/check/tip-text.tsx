import type { ReactNode } from "react";
import { withFrench } from "@/components/French";
import { SPEAKING_SECONDS, type SpeakingInput } from "@/lib/checks/types";
import type { Speech } from "@/lib/exam/speech";
import { writingTips, type WritingTip } from "@/lib/exam/writing-tips";
import { wordsText } from "./words-text";

/** Never "you forgot": the checks only know the words in our lists. */
function writingTipText(tip: WritingTip): string {
  switch (tip.kind) {
    case "length":
      return `${wordsText(tip.words)}. The task asks for ${tip.min} to ${tip.max}.`;
    case "paragraphs":
      return "All in one block. Try separating your ideas.";
    case "linking":
      return `${tip.simple ? "We found only simple linking words." : "We didn’t find any linking words."} Try « en plus », « donc » or « par contre ».`;
    case "repeated":
      return `You used « ${tip.word} » ${tip.times} times.`;
    case "greeting":
      return "We didn’t find a greeting, such as « Salut ».";
    case "sign-off":
      return "We didn’t find a sign-off, such as « À bientôt ».";
  }
}

/** What the tips need to know about a writing task. */
export type TaskLimits = { task: number; minWords: number; maxWords: number };

/** The tips for a submitted text, in words. */
export function tipsForWriting(text: string, task: TaskLimits): ReactNode[] {
  const { minWords, maxWords } = task;
  // In TCF Canada the first writing task is always a message to someone.
  return writingTips(text, { minWords, maxWords, message: task.task === 1 }).map((tip) => withFrench(writingTipText(tip)));
}

/** Only the numbers are kept, so nobody knows why there are none. */
function speechText(speech: Speech | null, maxSeconds: number): string {
  if (!speech) return "There is no feedback for this one: nothing was recorded, or we couldn’t measure it.";
  const { seconds, pauses } = speech;
  const spoken = `You spoke for about ${seconds} of ${maxSeconds} seconds.`;
  return pauses ? `${spoken} About ${pauses} ${pauses === 1 ? "pause" : "pauses"} longer than 3 seconds.` : spoken;
}

/** The numbers of each question, in words. */
export function tipsForSpeaking(speaking: Extract<SpeakingInput, { skipped: false }>): ReactNode[] {
  return (["i3", "t1"] as const).map((id, i) => (
    <span key={id}>
      <strong>Question {i + 1}:</strong> {speechText(speaking[id], SPEAKING_SECONDS[id])}
    </span>
  ));
}
