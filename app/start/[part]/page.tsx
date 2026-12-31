import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LevelPart } from "@/components/check/LevelPart";
import { isPart, partNames } from "@/components/check/parts";
import { requireUser } from "@/lib/auth";
import { latestCheck } from "@/lib/checks/service";
import { itemIds, levelMinutes } from "@/lib/exam/sets";

export async function generateMetadata({ params }: PageProps<"/start/[part]">): Promise<Metadata> {
  const { part } = await params;
  return { title: `${isPart(part) ? partNames[part] : "Initial test"} · Route Sept` };
}

/** One part of the initial test. Only the part whose turn it is opens; a finished one leads to its result. */
export default async function PartPage({ params }: PageProps<"/start/[part]">) {
  const user = await requireUser();
  const { part } = await params;
  if (!isPart(part)) notFound();
  const check = await latestCheck(user.id);
  if (!check || part === "writing" || part === "speaking") redirect("/start");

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
