import type { Metadata } from "next";
import { TestRunner } from "@/components/test-runner/TestRunner";
import { getExtraTime } from "@/lib/account/service";
import { requireUser } from "@/lib/auth";
import { withExtra } from "@/lib/exam/extra-time";
import { durationSeconds, itemIds } from "@/lib/exam/sets";

export const metadata: Metadata = { title: "Listening test · Route Sept" };

export default async function ListeningPage({ searchParams }: PageProps<"/practice/listening">) {
  const user = await requireUser();
  const { attempt } = await searchParams;
  const extra = await getExtraTime(user.id);
  return (
    <TestRunner
      key={user.id}
      userId={user.id}
      wanted={typeof attempt === "string" ? attempt : null}
      questions={itemIds("L", "short").length}
      minutes={Math.round(withExtra(durationSeconds("L", "short"), extra) / 60)}
      extra={extra}
    />
  );
}
