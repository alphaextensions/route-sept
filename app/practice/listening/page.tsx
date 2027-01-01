import type { Metadata } from "next";
import { cookies } from "next/headers";
import { TestRunner } from "@/components/test-runner/TestRunner";
import { VisitorTest } from "@/components/test-runner/VisitorTest";
import { getExtraTime } from "@/lib/account/service";
import { requireUser, verifiedUser } from "@/lib/auth";
import { withExtra } from "@/lib/exam/extra-time";
import { durationSeconds, itemIds } from "@/lib/exam/sets";
import { hadSession } from "@/lib/supabase/session-cookie";

export const metadata: Metadata = { title: "Listening test · Route Sept" };

const test = { questions: itemIds("L", "short").length };
const seconds = durationSeconds("L", "short");

export default async function ListeningPage({ searchParams }: PageProps<"/practice/listening">) {
  const { attempt } = await searchParams;
  // Someone who asks for a saved test has an account.
  if (attempt === undefined && !(await verifiedUser())) {
    return <VisitorTest {...test} minutes={Math.round(seconds / 60)} hadSession={hadSession((await cookies()).getAll())} />;
  }
  const user = await requireUser();
  const extra = await getExtraTime(user.id);
  return (
    <TestRunner
      key={user.id}
      userId={user.id}
      wanted={typeof attempt === "string" ? attempt : null}
      {...test}
      minutes={Math.round(withExtra(seconds, extra) / 60)}
      extra={extra}
    />
  );
}
