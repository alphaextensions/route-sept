import "server-only";
import { course } from "@/lib/course/content";

const names = new Map([
  ...course.mocks.flatMap(({ title, papers }) => papers.map(({ id, skill }) => [id, `${title}: ${skill}`] as const)),
  ...course.modules.flatMap((module, m) =>
    module.lessons.map((lesson, l) => [
      lesson.id,
      lesson.kind === "checkpoint" ? `Checkpoint ${m + 1}: ${module.title}` : `${m + 1}.${l + 1} ${lesson.title}`,
    ] as const),
  ),
]);
/** A lesson or paper as staff call it, such as "2.3 Its title". An id that the course no longer has stays an id. */
export const lessonName = (id: string) => names.get(id) ?? id;

/** Its address in the content pages, at a step if there is one. */
export const lessonPath = (id: string, stepId?: string | null) => `/admin/content/${id}${stepId ? `#step-${stepId}` : ""}`;
