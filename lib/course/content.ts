import "server-only";
import bundle from "@/content/course/bundle.json";
import { courseBundle, type CourseFile, type LessonFile, type Step } from "@/content/course/schema";
import { isMarked, isTask } from "@/content/course/steps";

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
};
export type Module = Omit<CourseFile["modules"][number], "lessons"> & {
  /** Four lessons, then the checkpoint. */
  lessons: LessonInfo[];
};
export type Lesson = LessonInfo & { steps: Step[]; phrases: LessonFile["phrases"] };

/** Reads a bundle made by `scripts/build-course.ts`. The site uses the course below; tests pass their own. */
export function loadCourse(raw: unknown) {
  const { course: outline, lessons: files } = courseBundle.parse(raw);
  const written = new Map(Object.entries(files));

  function info(entry: Pick<LessonInfo, "id" | "kind" | "title" | "goal" | "moduleId">): LessonInfo {
    const file = written.get(entry.id);
    return { ...entry, written: !!file, minutes: file?.minutes ?? null, markedSteps: file?.steps.filter(isMarked).length ?? 0, tasks: file?.steps.filter(isTask).map(({ id }) => id) ?? [] };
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
  const infos = new Map(modules.flatMap((module) => module.lessons).map((lesson) => [lesson.id, lesson]));

  return {
    /** The outline. It carries no lesson content, so any page may show it. */
    course: { title: outline.title, modules },
    /** Every lesson id, checkpoints included, in course order. */
    lessonOrder: [...infos.keys()],
    /** One lesson with its content, for learners who may open it. Undefined when unknown or not written yet. */
    getLesson(id: string): Lesson | undefined {
      const lesson = infos.get(id);
      const file = written.get(id);
      return lesson && file && { ...lesson, steps: file.steps, phrases: file.phrases };
    },
  };
}

export const { course, lessonOrder, getLesson } = loadCourse(bundle);
