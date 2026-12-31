import type { ReactNode } from "react";
import { withFrench } from "@/components/French";
import { SPEAKING_SECONDS, type SpeakingInput } from "@/lib/checks/types";
import type { Speech } from "@/lib/exam/speech";
import { countWords } from "@/lib/exam/words";
import { needsParagraphs, writingTips, type WritingTip } from "@/lib/exam/writing-tips";
import { wordsText } from "./words-text";

const slips = (found: { wrote: string; write: string }[]) => found.map(({ wrote, write }) => `« ${write} », not « ${wrote} »`).join("; ");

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
    case "elision":
      return `Drop the vowel before another one: ${slips(tip.found)}.`;
    case "accents":
      return `An accent or cedilla is missing: ${slips(tip.found)}.`;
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

const checkNames: Record<WritingTip["kind"], string> = {
  length: "the number of words",
  paragraphs: "paragraphs",
  linking: "linking words",
  elision: "words such as « je » before a vowel",
  accents: "the accents of common words",
  repeated: "repeated words",
  greeting: "a greeting",
  "sign-off": "a sign-off",
};
/** The checks that found nothing to flag, by name. Empty for an empty text, where only the length was checked. */
export function passedChecks(text: string, { task, minWords, maxWords }: TaskLimits): ReactNode {
  if (!text.trim()) return null;
  const flagged = new Set(writingTips(text, { minWords, maxWords, message: task === 1 }).map(({ kind }) => kind));
  const passed = (Object.keys(checkNames) as WritingTip["kind"][])
    .filter((kind) => !flagged.has(kind) && (kind !== "paragraphs" || needsParagraphs(countWords(text), maxWords)) && (task === 1 || (kind !== "greeting" && kind !== "sign-off")))
    .map((kind) => checkNames[kind]);
  return passed.length ? withFrench(`Checked, with nothing to flag: ${passed.join(", ")}.`) : null;
}
/** Beside the tips for a text, wherever they stand. */
export const WRITING_CHECKS_LIMIT =
  "These are automatic checks. They look at the shape of your text and a few common slips, not the quality of your French, and they miss most mistakes. No teacher reads or marks it.";

/** Only the numbers are kept, so nobody knows why there are none. */
function speechText(speech: Speech | null, maxSeconds: number): string {
  if (!speech) return "There is no feedback for this one: nothing was recorded, or we couldn’t measure it.";
  const { seconds, pauses } = speech;
  // More than that takes extra time.
  const spoken = `You spoke for about ${seconds} ${seconds > maxSeconds ? "seconds, with your extra time" : `of ${maxSeconds} seconds`}.`;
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
