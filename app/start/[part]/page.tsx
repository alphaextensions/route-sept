import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ForgetDraft } from "@/components/check/ForgetDraft";
import { LevelPart } from "@/components/check/LevelPart";
import { isPart, partNames } from "@/components/check/parts";
import { WritingFeedback } from "@/components/check/WritingFeedback";
import { WritingPart } from "@/components/check/WritingPart";
import { requireUser } from "@/lib/auth";
import { getDraft, latestCheck, WRITING_TASK } from "@/lib/checks/service";
import type { Check } from "@/lib/checks/types";
import { getWritingTask } from "@/lib/content";
import { itemIds, levelMinutes } from "@/lib/exam/sets";

export async function generateMetadata({ params }: PageProps<"/start/[part]">): Promise<Metadata> {
  const { part } = await params;
  return { title: `${isPart(part) ? partNames[part] : "Initial test"} · Route Sept` };
}

/** One part of the initial test. Only the part whose turn it is opens; a finished one leads to its result or feedback. */
export default async function PartPage({ params }: PageProps<"/start/[part]">) {
  const user = await requireUser();
  const { part } = await params;
  if (!isPart(part)) notFound();
  const check = await latestCheck(user.id);
  if (!check || part === "speaking") redirect("/start");
  if (part === "writing") return <Writing userId={user.id} check={check} />;

  const { attemptId, right } = check[part];
  if (right !== null) redirect(`/results/${attemptId}`);
  if (check.current !== part) redirect("/start");
  const paper = part === "listening" ? "L" : "R";
  return (
    <LevelPart
      key={attemptId}
      userId={user.id}
      part={part}
      attemptId={attemptId}
      questions={itemIds(paper, "level").length}
      minutes={levelMinutes(paper)}
    />
  );
}

async function Writing({ userId, check }: { userId: string; check: Check }) {
  const task = getWritingTask(WRITING_TASK)!;
  if (check.writing) {
    return (
      <>
        <ForgetDraft userId={userId} checkId={check.id} />
        <WritingFeedback text={check.writing.text} task={task} speakingNext={check.current === "speaking"} />
      </>
    );
  }
  if (check.current !== "writing") redirect("/start");
  // The browser gets only what it shows: the model answer comes after the text.
  return (
    <WritingPart
      key={check.id}
      userId={userId}
      checkId={check.id}
      saved={await getDraft(userId, check.id)}
      prompt={task.prompt}
      minWords={task.minWords}
      maxWords={task.maxWords}
    />
  );
}
