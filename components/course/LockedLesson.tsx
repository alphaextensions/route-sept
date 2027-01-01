import Link from "next/link";
import { CardPage } from "@/components/CardPage";
import { withFrench } from "@/components/French";
import type { LessonInfo, Module } from "@/lib/course/content";

/** In place of a lesson that needs premium. It says only what the course page says too. */
export function LockedLesson({ module, lesson }: { module: Pick<Module, "title">; lesson: Pick<LessonInfo, "title" | "goal"> & { kind: LessonInfo["kind"] | "mock exam" | "practice" } }) {
  return (
    <CardPage>
      <p className="font-bold text-muted">{withFrench(module.title)}</p>
      <h1>{withFrench(lesson.title)}</h1>
      <p>{withFrench(lesson.goal)}</p>
      <p className="note">
        This {lesson.kind} is part of premium. The first module, the initial test and the listening test are free.
      </p>
      <Link href="/pricing" prefetch={false} className="btn">
        See what premium adds
      </Link>
      <Link href="/learn" prefetch={false} className="link self-center">
        Back to the course
      </Link>
    </CardPage>
  );
}
