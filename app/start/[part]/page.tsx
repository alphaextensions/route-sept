import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ForgetDraft } from "@/components/check/ForgetDraft";
import { LevelPart } from "@/components/check/LevelPart";
import { isPart, partNames } from "@/components/check/parts";
import { SpeakingFeedback } from "@/components/check/SpeakingFeedback";
import { SpeakingPart } from "@/components/check/SpeakingPart";
import { WritingFeedback } from "@/components/check/WritingFeedback";
import { WritingPart } from "@/components/check/WritingPart";
import { getExtraTime } from "@/lib/account/service";
import { requireUser } from "@/lib/auth";
import { getDraft, latestCheck, WRITING_TASK } from "@/lib/checks/service";
import type { Check } from "@/lib/checks/types";
import { getInterview, getOpinion, getWritingTask } from "@/lib/content";
import { withExtra } from "@/lib/exam/extra-time";
import { durationSeconds, itemIds } from "@/lib/exam/sets";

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
  if (!check) redirect("/start");
  if (part === "writing") return <Writing userId={user.id} check={check} />;
  if (part === "speaking") return <Speaking userId={user.id} check={check} />;

  const { attemptId, right } = check[part];
  if (right !== null) redirect(`/results/${attemptId}`);
  if (check.current !== part) redirect("/start");
  const paper = part === "listening" ? "L" : "R";
  const extra = await getExtraTime(user.id);
  return (
    <LevelPart
      key={attemptId}
      userId={user.id}
      part={part}
      attemptId={attemptId}
      questions={itemIds(paper, "level").length}
      minutes={Math.round(withExtra(durationSeconds(paper, "level"), extra) / 60)}
      extra={extra}
    />
  );
}

async function Writing({ userId, check }: { userId: string; check: Check }) {
  // Also when the test is finished and its text was deleted.
  if (!check.writing && check.current !== "writing") redirect("/start");
  const task = getWritingTask(WRITING_TASK)!;
  return (
    <>
      <ForgetDraft userId={userId} checkId={check.id} begunAt={check.startedAt} submitted={!!check.writing} />
      {check.writing ? (
        <WritingFeedback text={check.writing.text} task={task} speakingNext={check.current === "speaking"} />
      ) : (
        // The browser gets only what it shows: the model answer comes after the text.
        <WritingPart
          key={check.id}
          userId={userId}
          checkId={check.id}
          saved={await getDraft(userId, check.id)}
          prompt={task.prompt}
          minWords={task.minWords}
          maxWords={task.maxWords}
          extra={await getExtraTime(userId)}
        />
      )}
    </>
  );
}

async function Speaking({ userId, check }: { userId: string; check: Check }) {
  const interview = getInterview("i3")!;
  const opinion = getOpinion("t1")!;
  if (check.speaking) return <SpeakingFeedback speaking={check.speaking} opinion={opinion} />;
  if (check.current !== "speaking") redirect("/start");
  // The browser gets only what it shows: the ideas for and against come at the end.
  return (
    <SpeakingPart
      key={check.id}
      userId={userId}
      checkId={check.id}
      extra={await getExtraTime(userId)}
      questions={{
        i3: { text: interview.question, audio: `/${interview.audio}` },
        t1: { text: opinion.question, audio: `/${opinion.audio}` },
      }}
    />
  );
}
