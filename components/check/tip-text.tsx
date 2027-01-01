import type { ReactNode } from "react";
import { withFrench } from "@/components/French";
import { SPEAKING_SECONDS, type SpeakingInput } from "@/lib/checks/types";
import type { GrammarRule } from "@/lib/exam/grammar-slips";
import type { Speech } from "@/lib/exam/speech";
import { countWords } from "@/lib/exam/words";
import { needsParagraphs, writingTips, type WritingTip } from "@/lib/exam/writing-tips";
import { wordsText } from "./words-text";

/** Only the places are the learner's. Never what to write there instead: that a program can't know. */
const at = (found: string[]) => `Look again at ${found.map((place) => `« ${place} »`).join(", ")}.`;

/** The rule behind each mistake, with an example of its own that is right for everyone. Where the learner should look follows. */
export const grammarRules: Record<GrammarRule, string> = {
  auxiliary: "Verbs such as « aller », « venir », « arriver » and « rester » take « être » in the past, not « avoir »: « je suis allé(e) ».",
  reflexive: "Verbs with « se » take « être » in the past, not « avoir »: « je me suis levé(e) ».",
  agreement: "After « être », the word agrees with the person or thing: « elle est arrivée », « ils sont arrivés ».",
  negation: "In writing, « pas » keeps its « ne » before the verb: « je ne sais pas ».",
  participle: "After « avoir », use the past form, which sounds like the « -er » one: « j’ai mangé ».",
  infinitive: "After « aller », « pouvoir », « vouloir » or « devoir », the verb keeps its « -er »: « je vais manger ».",
  quantity: "After « beaucoup » or « trop », use « de » alone, not « des » or « du »: « beaucoup de voitures ».",
  contraction: "« à » and « de » join with « le » and « les », but not with « la »: « je vais au marché », « je vais à la poste ».",
  si: "After « si » for a condition, use the present or the imparfait: « si j’ai le temps », « si j’avais le temps ».",
  subjunctive: "This « que » needs the subjunctive: « il faut que tu sois là ».",
  depuis: "For something that still goes on, « depuis » takes the present: « j’habite ici depuis deux ans ».",
  espérer: "« Espérer » takes the verb without « de »: « j’espère venir ».",
  age: "Age takes « avoir », not « être »: « j’ai trente ans ».",
  country: "Countries and provinces with « le » take « au », not « en »: « au Canada ».",
  address: "You use both « tu » and « vous ». To one person, choose one of them and keep it, in « ton » or « votre » too.",
};
export const elisionRule = "Words such as « je », « que » and « ce » lose their vowel before another one: « j’habite », « parce qu’il », « c’est ».";
export const accentRule = "An accent or cedilla is missing: « très », « français », « à midi ».";

/** Never "you forgot": the checks only know the words in our lists. */
function writingTipText(tip: WritingTip): string {
  switch (tip.kind) {
    case "length":
      return `${wordsText(tip.words)}. The task asks for ${tip.min} to ${tip.max}.`;
    case "paragraphs":
      return "All in one block. Try separating your ideas.";
    case "linking":
      return `${tip.simple ? "We found only simple linking words." : "We didn’t find any linking words."} Try « en plus », « donc » or « par contre ».`;
    case "grammar":
      return tip.rule === "address" ? grammarRules.address : `${grammarRules[tip.rule]} ${at(tip.found)}`;
    case "repeated":
      return `You used « ${tip.word} » ${tip.times} times.`;
    case "elision":
      return `${elisionRule} ${at(tip.found)}`;
    case "accents":
      return `${accentRule} ${at(tip.found)}`;
    case "greeting":
      return "We didn’t find a greeting, such as « Salut ».";
    case "sign-off":
      return "We didn’t find a sign-off, such as « À bientôt ».";
  }
}

/** What is not found any more, in words. Never that the text is right there now: the learner may only have left it out. */
function goneTipText(tip: WritingTip): string {
  const gone = (found: string[]) => `Not found any more: ${found.map((place) => `« ${place} »`).join(", ")}.`;
  switch (tip.kind) {
    case "length":
      return tip.words < tip.min ? "The text is not too short any more." : "The text is not too long any more.";
    case "paragraphs":
      return "The text is not all in one block any more.";
    case "linking":
      return tip.simple ? "We now find more than simple linking words." : "We now find linking words.";
    case "grammar":
      return tip.rule === "address" ? "We don’t find « tu » and « vous » mixed any more." : `${grammarRules[tip.rule]} ${gone(tip.found)}`;
    case "repeated":
      return `« ${tip.word} » is not repeated as often any more.`;
    case "elision":
      return `${elisionRule} ${gone(tip.found)}`;
    case "accents":
      return `${accentRule} ${gone(tip.found)}`;
    case "greeting":
      return "We now find a greeting.";
    case "sign-off":
      return "We now find a sign-off.";
  }
}
export const tipTexts = (tips: WritingTip[]): ReactNode[] => tips.map((tip) => withFrench(writingTipText(tip)));
export const goneTipTexts = (tips: WritingTip[]): ReactNode[] => tips.map((tip) => withFrench(goneTipText(tip)));

/** What the tips need to know about a writing task. */
export type TaskLimits = { task: number; minWords: number; maxWords: number };

/** The tips for a submitted text, in words. */
export function tipsForWriting(text: string, task: TaskLimits): ReactNode[] {
  const { minWords, maxWords } = task;
  // In TCF Canada the first writing task is always a message to someone.
  return tipTexts(writingTips(text, { minWords, maxWords, message: task.task === 1 }));
}

const checkNames: Record<WritingTip["kind"], string> = {
  length: "the number of words",
  paragraphs: "paragraphs",
  linking: "linking words",
  elision: "words such as « je » before a vowel",
  accents: "the accents of common words",
  grammar: "some common grammar mistakes",
  repeated: "repeated words",
  greeting: "a greeting",
  "sign-off": "a sign-off",
};
/** What the checks looked for in this text, whatever they found. Never that a part of it is right: they can't know. */
export function checksMade(text: string, { task, maxWords }: TaskLimits): ReactNode {
  if (!text.trim()) return null;
  const made = (Object.keys(checkNames) as WritingTip["kind"][])
    .filter((kind) => (kind !== "paragraphs" || needsParagraphs(countWords(text), maxWords)) && (task === 1 || (kind !== "greeting" && kind !== "sign-off")))
    .map((kind) => checkNames[kind]);
  return withFrench(`These checks looked only for: ${made.join(", ")}.`);
}
/** Beside the tips for a text, wherever they stand. `checklist`: there is one to go through, before the model answer. */
export const checksLimit = (checklist: boolean) =>
  `They catch only certain kinds of mistake, and miss most. They can’t judge the meaning, or whether your text answers the task, and no teacher reads it. ${checklist ? "Go through the checklist, then compare" : "Compare"} your text with the model answer.`;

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
