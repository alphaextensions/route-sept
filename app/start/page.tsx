import type { Metadata } from "next";
import { CheckResult } from "@/components/check/CheckResult";
import { Overview } from "@/components/check/Overview";
import { getExtraTime } from "@/lib/account/service";
import { requireUser } from "@/lib/auth";
import { getDraft, latestCheck, WRITING_TASK } from "@/lib/checks/service";
import { getWritingTask } from "@/lib/content";
import { WRITING_MINUTES } from "@/lib/checks/types";
import { course } from "@/lib/course/content";
import { withExtra } from "@/lib/exam/extra-time";
import { durationSeconds } from "@/lib/exam/sets";
import { begin } from "./actions";

export const metadata: Metadata = { title: "Initial test · Route Sept" };

export default async function StartPage({ searchParams }: PageProps<"/start">) {
  const user = await requireUser();
  const check = await latestCheck(user.id);
  if (check?.finishedAt) return <CheckResult check={check} task={getWritingTask(WRITING_TASK)!} begin={begin} modules={course.modules.map(({ id, title, skill }) => ({ id, title, skill }))} />;
  const extra = await getExtraTime(user.id);
  const minutes = (seconds: number) => Math.round(withExtra(seconds, extra) / 60);
  // Writing has no clock on the server: a text shows that it was begun.
  const started = !!check && (check.running || (check.current === "writing" && (await getDraft(user.id, check.id)).text !== ""));
  return (
    <Overview
      check={check}
      started={started}
      minutes={{
        listening: minutes(durationSeconds("L", "level")),
        reading: minutes(durationSeconds("R", "level")),
        writing: minutes(WRITING_MINUTES * 60),
        speaking: minutes(180),
      }}
      timeUp={(await searchParams).time === "up"}
      begin={begin}
    />
  );
}
