import type { Metadata } from "next";
import { CheckResult } from "@/components/check/CheckResult";
import { Overview } from "@/components/check/Overview";
import { requireUser } from "@/lib/auth";
import { getDraft, latestCheck, WRITING_TASK } from "@/lib/checks/service";
import { getWritingTask } from "@/lib/content";
import { WRITING_MINUTES } from "@/lib/checks/types";
import { levelMinutes } from "@/lib/exam/sets";
import { begin } from "./actions";

export const metadata: Metadata = { title: "Initial test · Route Sept" };

export default async function StartPage({ searchParams }: PageProps<"/start">) {
  const user = await requireUser();
  const check = await latestCheck(user.id);
  if (check?.finishedAt) return <CheckResult check={check} task={getWritingTask(WRITING_TASK)!} begin={begin} />;
  // Writing has no clock on the server: a text shows that it was begun.
  const started = !!check && (check.running || (check.current === "writing" && (await getDraft(user.id, check.id)).text !== ""));
  return (
    <Overview
      check={check}
      started={started}
      minutes={{ listening: levelMinutes("L"), reading: levelMinutes("R"), writing: WRITING_MINUTES, speaking: 3 }}
      timeUp={(await searchParams).time === "up"}
      begin={begin}
    />
  );
}
