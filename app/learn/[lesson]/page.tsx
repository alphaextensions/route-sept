import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonPlayer } from "@/components/course/LessonPlayer";
import { LockedLesson } from "@/components/course/LockedLesson";
import { requireUser } from "@/lib/auth";
import type { Draft } from "@/lib/checks/types";
import { canOpen } from "@/lib/course/access";
import { course, getLesson, lessonOrder, type Lesson } from "@/lib/course/content";
import { getProgress, getWork } from "@/lib/course/progress";
import { learnerSeed } from "@/lib/course/seed";

/** What the outline says about a lesson. It holds nothing of the lesson itself, so anyone may see it. */
function outlineOf(id: string) {
  const parent = course.modules.find(({ lessons }) => lessons.some((lesson) => lesson.id === id));
  return parent && { module: parent, lesson: parent.lessons.find((lesson) => lesson.id === id)! };
}

export async function generateMetadata({ params }: PageProps<"/learn/[lesson]">): Promise<Metadata> {
  const found = outlineOf((await params).lesson);
  return { title: `${found?.lesson.title ?? "The course"} · Route Sept` };
}

async function savedTexts(userId: string, { id, steps }: Lesson): Promise<Record<string, Draft>> {
  const writing = steps.filter(({ type }) => type === "write");
  const works = await Promise.all(writing.map((step) => getWork(userId, id, step.id)));
  return Object.fromEntries(
    writing.flatMap((step, i) => {
      const work = works[i];
      return work ? [[step.id, { text: work.body, rev: work.rev, writer: work.writer }]] : [];
    }),
  );
}

export default async function LessonPage({ params }: PageProps<"/learn/[lesson]">) {
  const user = await requireUser();
  const { lesson: id } = await params;
  // Asked before the lesson is read: whoever may not open it gets nothing of it.
  const access = await canOpen(user.id, id);
  if (access === "missing") notFound();
  const { module, lesson: info } = outlineOf(id)!;
  if (access === "premium") return <LockedLesson module={module} lesson={info} />;

  const lesson = getLesson(id)!;
  const nextId = lessonOrder.slice(lessonOrder.indexOf(id) + 1).find((later) => outlineOf(later)!.lesson.written);
  const [progress, texts, nextAccess] = await Promise.all([
    getProgress(user.id),
    savedTexts(user.id, lesson),
    nextId ? canOpen(user.id, nextId) : null,
  ]);
  const next = nextId ? outlineOf(nextId)!.lesson : null;
  const { kind, title, goal, minutes, steps, phrases } = lesson;
  return (
    <LessonPlayer
      key={id}
      userId={user.id}
      seed={learnerSeed(user.id)}
      lesson={{ id, kind, title, goal, minutes, steps, phrases }}
      moduleTitle={module.title}
      covers={kind === "checkpoint" ? module.lessons.filter((other) => other.kind === "lesson").map(({ id, title }) => ({ id, title })) : []}
      next={next && { id: next.id, title: next.title, kind: next.kind, locked: nextAccess !== "ok" }}
      saved={progress.get(id) ?? null}
      texts={texts}
    />
  );
}
