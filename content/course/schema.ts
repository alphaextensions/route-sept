// Relative imports with extensions: plain Node runs this file for the scripts.
import { z } from "zod";
import { countWords } from "../../lib/exam/words.ts";
import { isMarked, PAPERS, type PaperSkill } from "./steps.ts";

/**
 * The course: `course.json` lists modules and lessons; each lesson's steps live in `lessons/<id>.json`.
 * English explains, French is what the learner practises. French inside English text goes between « ».
 * As in the exam content, the right option is always options[0]; the page shuffles them.
 */
/** Every « is closed by a » before the text ends, in the right order. */
function quotesPair(value: string) {
  let open = 0;
  for (const char of value) {
    if (char === "«") open++;
    if (char === "»" && --open < 0) return false;
  }
  return open === 0;
}
const text = z.string().trim().min(1).refine(quotesPair, "« and » don't pair up");
const stepId = z.string().regex(/^[a-z0-9-]+$/);
const skill = z.enum(["exam", "listening", "reading", "writing", "speaking", "grammar"]);
/** Only in checkpoints: the id of the lesson that the step tests, so the result can say what to revisit. */
const lesson = z.string().optional();
const allDifferent = (items: string[]) => new Set(items).size === items.length;
/** `also`: other French that is as right as `fr` when the phrase comes back in review, such as the feminine. */
const phrase = z.object({ fr: text, en: text, also: z.array(text).min(1).max(6).optional() }).strict()
  .refine(({ fr, also }) => allDifferent([fr, ...(also ?? [])]), { path: ["also"], message: "An alternative repeats the phrase or another one" });
const allSame = (items: string[]) => new Set(items).size === 1;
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
  z.object({ id: stepId, type: z.literal("choice"), lesson, prompt: text, context: text.optional(), ...choice }).strict(),
  /** Type the missing word or words. `sentence` has one ___; every accepted spelling is in `answers`. */
  z.object({
    id: stepId, type: z.literal("gap"), lesson, prompt: text, sentence: text.regex(/^[^_]*___[^_]*$/, "needs exactly one ___"),
    answers: z.array(text.regex(/[\p{L}\p{N}]/u, "needs a letter or a digit")).min(1), hint: text.optional(), why: text,
  }).strict(),
  /** Put the words in order. `words` is the right order; the page shuffles them. */
  z.object({
    id: stepId, type: z.literal("order"), lesson, prompt: text,
    words: z.array(text).min(3).max(12).refine((words) => !allSame(words), "The words are all the same"),
    en: text, why: text.optional(),
  }).strict(),
  /** Match each left item to its right item. */
  z.object({
    id: stepId, type: z.literal("match"), lesson, prompt: text,
    pairs: z.array(z.object({ left: text, right: text }).strict()).min(4).max(6)
      .refine((pairs) => allDifferent(pairs.map((p) => p.left)), "Two left items are the same")
      .refine((pairs) => !allSame(pairs.map((p) => p.right)), "The right items are all the same"),
  }).strict(),
  /** The device reads `text` aloud; the learner types it. */
  z.object({
    id: stepId, type: z.literal("dictation"), lesson, prompt: text,
    text: text.max(140).regex(/\p{L}/u, "needs a letter").regex(/^\P{N}*$/u, "has a number: leave numbers out of dictations"),
    en: text,
  }).strict(),
  /** The device reads `script` aloud, once as in the exam; then one question. */
  z.object({
    id: stepId, type: z.literal("listen"), lesson, script: z.array(z.object({ voice: z.enum(["F", "M"]), text }).strict()).min(1),
    question: text, ...choice,
  }).strict(),
  /** A French text, then one question. `kind` names the document, such as "Email". */
  z.object({ id: stepId, type: z.literal("read"), lesson, kind: text, text, question: text, ...choice }).strict(),
  /** A writing task in the exam's form. Not scored: tips, a checklist and a model answer. */
  z.object({
    id: stepId, type: z.literal("write"), task, prompt: text, minWords: z.number().int().min(20), maxWords: z.number().int().max(200),
    checklist: z.array(text).min(3).max(6), modelAnswer: text,
  }).strict().superRefine(({ minWords, maxWords, modelAnswer }, ctx) => {
    const count = countWords(modelAnswer);
    if (minWords > maxWords) ctx.addIssue({ code: "custom", path: ["maxWords"], message: "maxWords is below minWords" });
    else if (count < minWords || count > maxWords) {
      ctx.addIssue({ code: "custom", path: ["modelAnswer"], message: `has ${count} words, not ${minWords} to ${maxWords}` });
    }
  }),
  /**
   * A speaking task. Recorded on the device only. Not scored: time, ideas and a sample answer.
   * `questions`: the examiner's, in French, asked aloud one after the other, each followed by its seconds to answer.
   * `checklist`: English lines that the learner ticks while listening to their own recording.
   * `replies`: in task 2, the examiner's short answers, one each time the learner says that they have asked a question.
   * `interruptions`: in task 3, the questions with which the examiner cuts in, and the second of the clock (`at`) for each.
   */
  z.object({
    id: stepId, type: z.literal("speak"), task, prompt: text, prepSeconds: z.number().int().min(0).max(120),
    seconds: z.number().int().min(20).max(270), ideas: z.array(text).min(2).max(6), modelAnswer: text,
    checklist: z.array(text).min(3).max(6).optional(),
    questions: z.array(z.object({ text, seconds: z.number().int().min(10).max(60) }).strict()).min(2).max(8).optional(),
    replies: z.array(text.refine((reply) => countWords(reply) <= 8, "has more than 8 words")).min(6).max(16).refine(allDifferent, "Two replies are the same").optional(),
    interruptions: z.array(z.object({ text, at: z.number().int().min(20) }).strict()).min(3).max(5).optional(),
  }).strict().superRefine(({ task, seconds, questions, replies, interruptions }, ctx) => {
    const issue = (path: PropertyKey[], message: string) => ctx.addIssue({ code: "custom", path, message });
    if (replies && task !== 2) issue(["replies"], "Only task 2 has replies");
    if (interruptions && task !== 3) issue(["interruptions"], "Only task 3 has interruptions");
    if (questions && (replies || interruptions)) issue(["questions"], "A task with replies or interruptions has no questions");
    interruptions?.forEach(({ at }, i) => {
      const next = interruptions[i + 1]?.at ?? seconds;
      if (next - at < 30) issue(["interruptions", i, "at"], `leaves ${next - at} seconds to answer, less than 30`);
    });
    const needed = questions?.reduce((sum, question) => sum + question.seconds, 0) ?? 0;
    if (seconds < needed) ctx.addIssue({ code: "custom", path: ["seconds"], message: `is ${seconds}, but the questions take ${needed}` });
  }),
]);
export type Step = z.infer<typeof step>;

export const lessonFile = z
  .object({
    id: z.string().regex(/^m\d\d-(l[1-4]|check)$/),
    minutes: z.number().int().min(10).max(150),
    steps: z.array(step).min(8).max(22),
    /** Phrases worth keeping. They come back in spaced review. */
    phrases: z.array(phrase).max(12),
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
      const moduleId = lesson.id.slice(0, 3);
      lesson.steps.forEach((s, i) => {
        if (isMarked(s) && !(s.lesson?.startsWith(`${moduleId}-l`) && /^m\d\d-l[1-4]$/.test(s.lesson))) {
          ctx.addIssue({ code: "custom", path: ["steps", i, "lesson"], message: `A checkpoint step names a lesson of its module, such as ${moduleId}-l1` });
        }
      });
      if (count < lesson.steps.length) ctx.addIssue({ code: "custom", path: ["steps"], message: "A checkpoint has only marked steps" });
      if (count !== 12) ctx.addIssue({ code: "custom", path: ["steps"], message: "A checkpoint has exactly 12 marked steps" });
      if (lesson.phrases.length) ctx.addIssue({ code: "custom", path: ["phrases"], message: "A checkpoint has no phrases" });
    } else {
      lesson.steps.forEach((s, i) => {
        if (isMarked(s) && s.lesson !== undefined) {
          ctx.addIssue({ code: "custom", path: ["steps", i, "lesson"], message: "Only checkpoint steps name a lesson" });
        }
      });
      if (!lesson.steps.some((s) => s.type === "explain")) ctx.addIssue({ code: "custom", path: ["steps"], message: "A lesson needs an explain step" });
      if (count < 6) ctx.addIssue({ code: "custom", path: ["steps"], message: "A lesson needs at least 6 marked steps" });
      if (lesson.phrases.length < 6) ctx.addIssue({ code: "custom", path: ["phrases"], message: "A lesson needs at least 6 phrases" });
    }
  });
export type LessonFile = z.infer<typeof lessonFile>;

/** The most words that a recording and a text may have, by the level of their module. */
export const MAX_WORDS = { B1: { listen: 60, read: 120 }, B2: { listen: 200, read: 300 } } as const;

/** Where a lesson of this level has a recording or a text that is too long. */
export function tooLong(steps: LessonFile["steps"], level: keyof typeof MAX_WORDS) {
  return steps.flatMap((step, i) => {
    if (step.type !== "listen" && step.type !== "read") return [];
    const words = countWords(step.type === "listen" ? step.script.map((line) => line.text).join(" ") : step.text);
    const most = MAX_WORDS[level][step.type];
    return words > most ? [{ path: ["steps", i, step.type === "listen" ? "script" : "text"], message: `has ${words} words, more than ${most} (${level})` }] : [];
  });
}

/** The most words of a recording or text in each third of its paper, and of all of them together: what fits the time. */
const PAPER_WORDS = { listening: { thirds: [60, 120, 200], all: 2_800 }, reading: { thirds: [120, 200, 300], all: 4_800 } } as const;
const WRITING_WORDS = [[60, 120], [120, 150], [120, 180]] as const;
const SPEAKING_SECONDS = [[0, 120], [120, 210], [0, 270]] as const;
const paperStep = {
  listening: { type: "listen", id: "q" }, reading: { type: "read", id: "q" }, writing: { type: "write", id: "w" }, speaking: { type: "speak", id: "s" },
} as const;

/** One paper of a mock exam, in `lessons/<mock>-<skill>.json`. Its questions go from easier to harder, 13 of each third. */
export const paperFile = z
  .object({ id: z.string().regex(/^x\d\d-(listening|reading|writing|speaking)$/), steps: z.array(step) })
  .strict()
  .superRefine((paper, ctx) => {
    const issue = (path: PropertyKey[], message: string) => ctx.addIssue({ code: "custom", path, message });
    const skill = paper.id.slice(4) as PaperSkill;
    // Zod runs this also when the id is wrong.
    if (!(skill in PAPERS)) return;
    const { type, id } = paperStep[skill];
    const { steps: count } = PAPERS[skill];
    if (paper.steps.length !== count) issue(["steps"], `A ${skill} paper has exactly ${count} steps`);
    let all = 0;
    paper.steps.forEach((s, i) => {
      const at = (key: string) => ["steps", i, key];
      if (s.id !== `${id}${i + 1}`) issue(at("id"), `Expected "${id}${i + 1}"`);
      if (s.type !== type) return issue(at("type"), `A ${skill} paper has only ${type} steps`);
      if (s.type === "listen" || s.type === "read") {
        if (s.lesson !== undefined) issue(at("lesson"), "Only checkpoint steps name a lesson");
        const { thirds } = PAPER_WORDS[s.type === "listen" ? "listening" : "reading"];
        const words = countWords(s.type === "listen" ? s.script.map((line) => line.text).join(" ") : s.text);
        const most = thirds[Math.min(Math.floor((i * 3) / count), 2)];
        all += words;
        if (words > most) issue(at(s.type === "listen" ? "script" : "text"), `has ${words} words, more than ${most} in this third of the paper`);
      }
      if (s.type !== "write" && s.type !== "speak") return;
      if (i > 2) return;
      if (s.task !== i + 1) issue(at("task"), `Expected ${i + 1}: the tasks are in order`);
      if (s.type === "write") {
        const [least, most] = WRITING_WORDS[i];
        if (s.minWords !== least || s.maxWords !== most) issue(at("minWords"), `Task ${i + 1} has ${least} to ${most} words`);
        return;
      }
      const [prepare, speak] = SPEAKING_SECONDS[i];
      if (s.prepSeconds !== prepare || s.seconds !== speak) issue(at("seconds"), `Task ${i + 1} has prepSeconds ${prepare} and seconds ${speak}`);
      if (!s.checklist) issue(at("checklist"), "Every speaking task of a paper has a checklist");
      if (i === 0 && !s.questions) issue(at("questions"), "Task 1 has the examiner's questions");
      // About five seconds to ask each one.
      const needed = s.questions?.reduce((sum, { seconds }) => sum + seconds + 5, 0) ?? 0;
      if (needed > speak) issue(at("questions"), `take ${needed} seconds with 5 to ask each one, more than ${speak}`);
    });
    if (skill === "listening" || skill === "reading") {
      const most = PAPER_WORDS[skill].all;
      if (all > most) issue(["steps"], `have ${all} words together, more than ${most}`);
    }
  });
export type PaperFile = z.infer<typeof paperFile>;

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
    /** Whole practice exams. Each has four papers, `lessons/<id>-<skill>.json`, and stands on the course page after the module `after`. */
    mocks: z.array(z.object({ id: z.string().regex(/^x\d\d$/), title: text, after: z.string() }).strict()).default([]),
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
    course.mocks.forEach((mock, m) => {
      if (course.mocks.findIndex(({ id }) => id === mock.id) < m) ctx.addIssue({ code: "custom", path: ["mocks", m, "id"], message: `Duplicate mock exam id "${mock.id}"` });
      if (!seen.has(mock.after)) ctx.addIssue({ code: "custom", path: ["mocks", m, "after"], message: `No module "${mock.after}"` });
    });
  });
export type CourseFile = z.infer<typeof courseFile>;

/** `bundle.json`, written by `scripts/build-course.ts`: the outline, and every lesson and paper of a mock exam written so far, by id. */
export const courseBundle = z
  .object({ course: courseFile, lessons: z.record(z.string(), lessonFile), papers: z.record(z.string(), paperFile).default({}) })
  .strict();
