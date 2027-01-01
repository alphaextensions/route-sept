// Also run by plain Node, so imports are relative paths with extensions.
import { z } from "zod";

export const partsOfSpeech = [
  "noun", "noun (m)", "noun (f)", "noun (m or f)", "noun (plural)", "verb", "adjective", "adverb", "preposition", "conjunction", "pronoun", "determiner",
  "number", "expression", "exclamation",
] as const;

/** Small letters, with apostrophes and hyphens inside or an apostrophe at the end: what `keyOf` in lib/glossary.ts makes of a word. */
const form = z.string().regex(/^[\p{Ll}]+(?:['-][\p{Ll}]+)*'?$/u, "Write it in small letters, with a straight apostrophe");

const sense = z.strictObject({
  pos: z.enum(partsOfSpeech),
  /** In English and short: it has to fit a small box on a phone. */
  en: z.string().trim().min(1).max(90),
  /** The other written forms that lead here. The lemma itself needs no mention. */
  forms: z.array(form),
});

/** By lemma. More than one sense only where the word is two parts of speech, such as "devoir". */
export const glossaryFile = z.record(form, z.array(sense).min(1)).superRefine((glossary, context) => {
  for (const [lemma, senses] of Object.entries(glossary)) {
    const report = (message: string) => context.addIssue({ code: "custom", path: [lemma], message });
    if (new Set(senses.map(({ pos }) => pos)).size < senses.length) report("The same part of speech twice");
    for (const { forms } of senses) {
      if (new Set(forms).size < forms.length) report("The same form twice");
      if (forms.includes(lemma)) report("The lemma is among its own forms");
    }
  }
});
export type Glossary = z.infer<typeof glossaryFile>;
