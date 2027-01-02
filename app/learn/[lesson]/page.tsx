import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonPlayer } from "@/components/course/LessonPlayer";
import { LockedLesson } from "@/components/course/LockedLesson";
import { MockPage } from "@/components/course/mock/MockPage";
import { PaperPlayer } from "@/components/course/mock/PaperPlayer";
import { getSettings } from "@/lib/account/service";
import { requireUser } from "@/lib/auth";
import type { Draft } from "@/lib/checks/types";
import { accessTo, hasPremium } from "@/lib/course/access";
import { course, getLesson, getPaper, lessonOrder, withReplies, type Lesson, type Mock, type Paper } from "@/lib/course/content";
import { mockRows, skillModules } from "@/lib/course/mocks";
import { getLessonProgress, getProgress, getWorks } from "@/lib/course/progress";
import { learnerSeed } from "@/lib/course/seed";
import { levelRange } from "@/lib/exam/level-range";

/** What the outline says about a lesson. It holds nothing of the lesson itself, so anyone may see it. */
function outlineOf(id: string) {
  const parent = course.modules.find(({ lessons }) => lessons.some((lesson) => lesson.id === id));
  return parent && { module: parent, lesson: parent.lessons.find((lesson) => lesson.id === id)! };
}

const mockOf = (id: string) => course.mocks.find((mock) => mock.id === id);

export async function generateMetadata({ params }: PageProps<"/learn/[lesson]">): Promise<Metadata> {
  const { lesson: id } = await params;
  const paper = getPaper(id);
  const title = paper ? `${paper.title}: ${paper.skill}` : (mockOf(id)?.title ?? outlineOf(id)?.lesson.title);
  return { title: `${title ?? "The course"} · Route Sept` };
}

async function savedTexts(userId: string, { id, steps }: Pick<Lesson, "id" | "steps">): Promise<Record<string, Draft>> {
  if (!steps.some(({ type }) => type === "write")) return {};
  const works = await getWorks(userId, id);
  return Object.fromEntries(Object.entries(works).map(([step, { body, rev, writer }]) => [step, { text: body, rev, writer }]));
}

export default async function LessonPage({ params }: PageProps<"/learn/[lesson]">) {
  const user = await requireUser();
  const { lesson: id } = await params;
  const paper = getPaper(id);
  const mock = mockOf(paper?.mockId ?? id);
  if (mock) return <MockExam userId={user.id} mock={mock} paper={paper} />;
  // Asked before the lesson is read: whoever may not open it gets nothing of it.
  const premium = await hasPremium(user.id);
  const access = accessTo(id, premium);
  if (access === "missing") notFound();
  const { module, lesson: info } = outlineOf(id)!;
  if (access === "premium") return <LockedLesson module={module} lesson={info} />;

  const lesson = getLesson(id)!;
  const nextId = lessonOrder.slice(lessonOrder.indexOf(id) + 1).find((later) => outlineOf(later)!.lesson.written);
  const [saved, texts, { extraTime }] = await Promise.all([getLessonProgress(user.id, id), savedTexts(user.id, lesson), getSettings(user.id)]);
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
      next={next && { id: next.id, title: next.title, kind: next.kind, locked: accessTo(next.id, premium) !== "ok" }}
      saved={saved}
      texts={texts}
      extra={extraTime}
    />
  );
}

/** A mock exam, or one paper of it. */
async function MockExam({ userId, mock, paper }: { userId: string; mock: Mock; paper?: Paper }) {
  if (!(await hasPremium(userId))) {
    const goal = "Four papers in the shape of TCF Canada, each against the clock, with an explanation or a model answer for every question.";
    return <LockedLesson module={{ title: "Practice exams" }} lesson={{ title: mock.title, goal, kind: "mock exam" }} />;
  }
  if (!paper) {
    const [progress, { extraTime }] = await Promise.all([getProgress(userId), getSettings(userId)]);
    return <MockPage mock={mockRows([mock], progress)[0]} extra={extraTime} />;
  }
  const [saved, texts, { extraTime }] = await Promise.all([getLessonProgress(userId, paper.id), savedTexts(userId, paper), getSettings(userId)]);
  const { id, mockId, skill, title, minutes, steps } = paper;
  return (
    <PaperPlayer
      key={id}
      userId={userId}
      seed={learnerSeed(userId)}
      paper={{ id, mockId, skill, title, minutes, steps }}
      saved={saved}
      texts={texts}
      extra={extraTime}
      modules={skillModules(course.modules, skill)}
      withReplies={withReplies}
      level={saved && saved.runMarked !== null && (skill === "listening" || skill === "reading") ? { run: saved.run, range: levelRange(skill, steps.map(({ id }) => saved.answers[id]?.right ?? null), saved.asText?.length) } : null}
    />
  );
}
