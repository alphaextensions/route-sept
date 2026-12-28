import { z } from "zod";

const text = z.string().min(1);
const level = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);
const voice = z.enum(["F", "M"]);
/** The right answer is always options[0] in the file. Shuffle on the server; never send `answer` or `why` during an exam. */
const question = { id: text, level, question: text, options: z.array(text).length(4), answer: z.literal(0), why: text };
const seven = z.array(z.number().int()).length(7);

export const examContent = z.object({
  exam: z.literal("tcf-canada"),
  version: z.number().int().positive(),
  points: z.record(level, z.number().int()),
  nclcMinimum: z.object({ levels: seven, listening: seven, reading: seven, writing: seven, speaking: seven }).strict(),
  listening: z.array(z.object({ ...question, audio: text, script: z.array(z.object({ voice, text }).strict()).min(1) }).strict()),
  reading: z.array(z.object({ ...question, kind: text, text }).strict()),
  writing: z.array(z.object({ id: text, tasks: z.array(z.object({
    id: text, task: z.number().int().min(1).max(3), name: text, minWords: z.number().int(), maxWords: z.number().int(),
    prompt: text, documents: z.array(text).optional(), mustCover: z.array(text), modelAnswer: text,
  }).strict()).length(3) }).strict()),
  speaking: z.object({
    interview: z.array(z.object({ id: text, voice, audio: text, question: text }).strict()),
    rolePlays: z.array(z.object({ id: text, voice, audio: text, name: text, opening: text, ideas: z.array(text), facts: z.array(z.object({ match: z.string(), reply: text }).strict()) }).strict()),
    opinions: z.array(z.object({ id: text, voice, audio: text, question: text, for: text, against: text }).strict()),
  }).strict(),
  phrases: z.array(z.object({ title: text, items: z.array(z.object({ fr: text, en: text }).strict()) }).strict()),
}).strict().superRefine((content, ctx) => {
  const seen = new Set<string>();
  for (const paper of ["listening", "reading"] as const) {
    content[paper].forEach(({ id }, i) => {
      if (seen.has(id)) ctx.addIssue({ code: "custom", path: [paper, i, "id"], message: `Duplicate question id "${id}"` });
      seen.add(id);
    });
  }
});

export type ExamContent = z.infer<typeof examContent>;
