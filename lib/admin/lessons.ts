import "server-only";
import { course, type LessonInfo } from "@/lib/course/content";

const names = new Map(
  course.modules.flatMap((module, m) =>
    module.lessons.map((lesson, l) => [
      lesson.id,
      lesson.kind === "checkpoint" ? `Checkpoint ${m + 1}: ${module.title}` : `${m + 1}.${l + 1} ${lesson.title}`,
    ]),
  ),
);
/** A lesson as staff call it, such as "2.3 Its title". An id that the course no longer has stays an id. */
export const lessonName = (id: string) => names.get(id) ?? id;
export const lessonInfo = (id: string): LessonInfo | undefined =>
  course.modules.flatMap(({ lessons }) => lessons).find((lesson) => lesson.id === id);

/** Its address in the content pages, at a step if there is one. */
export const lessonPath = (id: string, stepId?: string | null) => `/admin/content/${id}${stepId ? `#step-${stepId}` : ""}`;
