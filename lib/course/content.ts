import "server-only";
import { createHash } from "node:crypto";
import bundle from "@/content/course/bundle.json";
import { courseBundle, type CourseFile, type LessonFile, type Step } from "@/content/course/schema";
import { isMarked, isTask, PAPERS, paperSkills, type PaperSkill } from "@/content/course/steps";

export type LessonInfo = {
  id: string;
  kind: "lesson" | "checkpoint";
  title: string;
  goal: string;
  moduleId: string;
  written: boolean;
  /** Null until the lesson is written. */
  minutes: number | null;
  markedSteps: number;
  /** The ids of its writing and speaking steps. */
  tasks: string[];
  /** Those of them that are written. */
  texts: string[];
};
export type Module = Omit<CourseFile["modules"][number], "lessons"> & {
  /** Four lessons, then the checkpoint. */
  lessons: LessonInfo[];
};
export type Lesson = LessonInfo & { steps: Step[]; phrases: LessonFile["phrases"] };

/** One paper of a mock exam. It has no phrases to keep, and stands in no module. */
export type Paper = { id: string; mockId: string; skill: PaperSkill; title: string; minutes: number; steps: Step[]; phrases: [] };
/** A whole practice exam, on the course page after the module `after`. */
export type Mock = { id: string; title: string; after: string; papers: Pick<Paper, "id" | "skill" | "minutes">[] };

/** As `save_lesson` in the database names the card of a phrase. */
const cardIdOf = (fr: string) => createHash("md5").update(fr).digest("hex");

/** Reads a bundle made by `scripts/build-course.ts`. The site uses the course below; tests pass their own. */
export function loadCourse(raw: unknown) {
  const { course: outline, lessons: files, papers: paperFiles } = courseBundle.parse(raw);
  const written = new Map(Object.entries(files));

  function info(entry: Pick<LessonInfo, "id" | "kind" | "title" | "goal" | "moduleId">): LessonInfo {
    const file = written.get(entry.id);
    return { ...entry, written: !!file, minutes: file?.minutes ?? null, markedSteps: file?.steps.filter(isMarked).length ?? 0, tasks: file?.steps.filter(isTask).map(({ id }) => id) ?? [], texts: file?.steps.filter(({ type }) => type === "write").map(({ id }) => id) ?? [] };
  }
  const modules = outline.modules.map((module): Module => ({
    ...module,
    lessons: [
      ...module.lessons.map((lesson) => info({ ...lesson, kind: "lesson", moduleId: module.id })),
      info({
        id: `${module.id}-check`, kind: "checkpoint", moduleId: module.id,
        title: "Checkpoint", goal: `Check what you have learned in “${module.title}”.`,
      }),
    ],
  }));
  /** In the order of the course, whatever their ids. Only whole ones: a mock exam appears once its four papers are written. */
  const placeOf = ({ after }: { after: string }) => outline.modules.findIndex(({ id }) => id === after);
  const mocks = outline.mocks.toSorted((one, two) => placeOf(one) - placeOf(two)).flatMap((mock): Mock[] =>
    paperSkills.every((skill) => paperFiles[`${mock.id}-${skill}`])
      ? [{ ...mock, papers: paperSkills.map((skill) => ({ id: `${mock.id}-${skill}`, skill, minutes: PAPERS[skill].minutes })) }]
      : [],
  );
  const papers = new Map(
    mocks.flatMap((mock) => mock.papers.map((paper): [string, Paper] => [
      paper.id, { ...paper, mockId: mock.id, title: mock.title, steps: paperFiles[paper.id].steps, phrases: [] },
    ])),
  );
  const also = new Map(
    Object.values(files).flatMap(({ phrases }) => phrases.flatMap(({ fr, also }) => (also ? [[cardIdOf(fr), also] as const] : []))),
  );
  const infos = new Map(modules.flatMap((module) => module.lessons).map((lesson) => [lesson.id, lesson]));

  /** Where the examiner replies to the learner's own questions, as in task 2 of the speaking exam: the module with the most of it. */
  const replies = modules
    .map(({ lessons }, i) => {
      const those = lessons.filter(({ id }) => written.get(id)?.steps.some((step) => step.type === "speak" && step.task === 2 && step.questions?.length));
      return { number: i + 1, lesson: those[0]?.id ?? "", count: those.length };
    })
    .reduce((most, module) => (module.count > most.count ? module : most), { number: 0, lesson: "", count: 0 });

  return {
    /** Null while no lesson has it. */
    withReplies: replies.count ? { number: replies.number, lesson: replies.lesson } : null,
    /** The outline. It carries no lesson content, so any page may show it. */
    course: { title: outline.title, modules, mocks },
    /** Every lesson id, checkpoints included, in course order. */
    lessonOrder: [...infos.keys()],
    /** One lesson with its content, for learners who may open it. Undefined when unknown or not written yet. */
    getLesson(id: string): Lesson | undefined {
      const lesson = infos.get(id);
      const file = written.get(id);
      return lesson && file && { ...lesson, steps: file.steps, phrases: file.phrases };
    },
    /** Other right forms of a phrase, by its card in the review. */
    alsoOf: (cardId: string): string[] | undefined => also.get(cardId),
    /** One paper of a mock exam with its content, for learners with premium. */
    getPaper: (id: string): Paper | undefined => papers.get(id),
  };
}

export const { course, withReplies, lessonOrder, getLesson, getPaper, alsoOf } = loadCourse(bundle);
