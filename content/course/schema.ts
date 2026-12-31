import { z } from "zod";

/**
 * The course: `course.json` lists modules and lessons; each lesson's steps live in `lessons/<id>.json`.
 * English explains, French is what the learner practises. French inside English text goes between « ».
 * As in the exam content, the right option is always options[0]; the page shuffles them.
 */
const text = z.string().trim().min(1);
const stepId = z.string().regex(/^[a-z0-9-]+$/);
const skill = z.enum(["exam", "listening", "reading", "writing", "speaking", "grammar"]);
const pair = z.object({ fr: text, en: text }).strict();
const allDifferent = (items: string[]) => new Set(items).size === items.length;
const choice = { options: z.array(text).length(4).refine(allDifferent, "Two options are the same"), answer: z.literal(0), why: text };
const task = z.union([z.literal(1), z.literal(2), z.literal(3)]);

const step = z.discriminatedUnion("type", [
  /** Teaching: short paragraphs in English, then examples. */
  z.object({
    id: stepId, type: z.literal("explain"), title: text, body: z.array(text).min(1).max(6),
    examples: z.array(z.object({ fr: text, en: text, note: text.optional() }).strict()).max(8).optional(),
  }).strict(),
  /** A short piece of exam or study advice. */
  z.object({ id: stepId, type: z.literal("tip"), title: text, body: z.array(text).min(1).max(4) }).strict(),
  /** One right answer of four. `context` is French shown above the question. */
  z.object({ id: stepId, type: z.literal("choice"), prompt: text, context: text.optional(), ...choice }).strict(),
  /** Type the missing word or words. `sentence` has one ___; every accepted spelling is in `answers`. */
  z.object({
    id: stepId, type: z.literal("gap"), prompt: text, sentence: text.refine((s) => s.split("___").length === 2, "needs exactly one ___"),
    answers: z.array(text).min(1), hint: text.optional(), why: text,
  }).strict(),
  /** Put the words in order. `words` is the right order; the page shuffles them. */
  z.object({ id: stepId, type: z.literal("order"), prompt: text, words: z.array(text).min(3).max(12), en: text, why: text.optional() }).strict(),
  /** Match each left item to its right item. */
  z.object({
    id: stepId, type: z.literal("match"), prompt: text,
    pairs: z.array(z.object({ left: text, right: text }).strict()).min(4).max(6)
      .refine((pairs) => allDifferent(pairs.map((p) => p.left)), "Two left items are the same"),
  }).strict(),
  /** The device reads `text` aloud; the learner types it. */
  z.object({ id: stepId, type: z.literal("dictation"), prompt: text, text: text.max(140), en: text }).strict(),
  /** The device reads `script` aloud, once as in the exam; then one question. */
  z.object({
    id: stepId, type: z.literal("listen"), script: z.array(z.object({ voice: z.enum(["F", "M"]), text }).strict()).min(1),
    question: text, ...choice,
  }).strict(),
  /** A French text, then one question. `kind` names the document, such as "Email". */
  z.object({ id: stepId, type: z.literal("read"), kind: text, text, question: text, ...choice }).strict(),
  /** A writing task in the exam's form. Not scored: tips, a checklist and a model answer. */
  z.object({
    id: stepId, type: z.literal("write"), task, prompt: text, minWords: z.number().int().min(20), maxWords: z.number().int().max(200),
    checklist: z.array(text).min(3).max(6), modelAnswer: text,
  }).strict().refine((s) => s.minWords <= s.maxWords, { path: ["maxWords"], message: "maxWords is below minWords" }),
  /** A speaking task. Recorded on the device only. Not scored: time, ideas and a sample answer. */
  z.object({
    id: stepId, type: z.literal("speak"), task, prompt: text, prepSeconds: z.number().int().min(0).max(120),
    seconds: z.number().int().min(20).max(270), ideas: z.array(text).min(2).max(6), modelAnswer: text,
  }).strict(),
]);
export type Step = z.infer<typeof step>;

const marked = new Set<Step["type"]>(["choice", "gap", "order", "match", "dictation", "listen", "read"]);
/** Steps with a right and a wrong answer. */
export const isMarked = (s: Step) => marked.has(s.type);

export const lessonFile = z
  .object({
    id: z.string().regex(/^m\d\d-(l[1-4]|check)$/),
    minutes: z.number().int().min(10).max(60),
    steps: z.array(step).min(8).max(22),
    /** Phrases worth keeping. They come back in spaced review. */
    phrases: z.array(pair).max(12),
  })
  .strict()
  .superRefine((lesson, ctx) => {
    const seen = new Set<string>();
    lesson.steps.forEach((s, i) => {
      if (seen.has(s.id)) ctx.addIssue({ code: "custom", path: ["steps", i, "id"], message: `Duplicate step id "${s.id}"` });
      seen.add(s.id);
    });
    const count = lesson.steps.filter(isMarked).length;
    if (lesson.id.endsWith("check")) {
      if (count !== lesson.steps.length) ctx.addIssue({ code: "custom", path: ["steps"], message: "A checkpoint has only marked steps" });
      if (count < 10) ctx.addIssue({ code: "custom", path: ["steps"], message: "A checkpoint needs at least 10 questions" });
      if (lesson.phrases.length) ctx.addIssue({ code: "custom", path: ["phrases"], message: "A checkpoint has no phrases" });
    } else {
      if (!lesson.steps.some((s) => s.type === "explain")) ctx.addIssue({ code: "custom", path: ["steps"], message: "A lesson needs an explain step" });
      if (count < 6) ctx.addIssue({ code: "custom", path: ["steps"], message: "A lesson needs at least 6 marked steps" });
      if (lesson.phrases.length < 6) ctx.addIssue({ code: "custom", path: ["phrases"], message: "A lesson needs at least 6 phrases" });
    }
  });
export type LessonFile = z.infer<typeof lessonFile>;

const lessonEntry = z.object({ id: z.string().regex(/^m\d\d-l[1-4]$/), title: text, goal: text }).strict();
export const courseFile = z
  .object({
    version: z.number().int().positive(),
    title: text,
    modules: z.array(
      z.object({
        id: z.string().regex(/^m\d\d$/), title: text, summary: text, skill, level: z.enum(["B1", "B2"]),
        /** Open to everyone who is signed in. The rest needs premium. */
        free: z.boolean(),
        /** Four lessons. A checkpoint `<module>-check` follows them. */
        lessons: z.array(lessonEntry).length(4),
      }).strict(),
    ).min(1),
  })
  .strict()
  .superRefine((course, ctx) => {
    const seen = new Set<string>();
    course.modules.forEach((module, m) => {
      if (seen.has(module.id)) ctx.addIssue({ code: "custom", path: ["modules", m, "id"], message: `Duplicate module id "${module.id}"` });
      seen.add(module.id);
      module.lessons.forEach((lesson, l) => {
        if (lesson.id !== `${module.id}-l${l + 1}`) {
          ctx.addIssue({ code: "custom", path: ["modules", m, "lessons", l, "id"], message: `Expected ${module.id}-l${l + 1}` });
        }
      });
    });
  });
export type CourseFile = z.infer<typeof courseFile>;

/** `bundle.json`, written by `scripts/build-course.ts`: the outline and every lesson written so far, by id. */
export const courseBundle = z.object({ course: courseFile, lessons: z.record(z.string(), lessonFile) }).strict();
