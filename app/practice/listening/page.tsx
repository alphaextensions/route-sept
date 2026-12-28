import type { Metadata } from "next";
import { TestRunner } from "@/components/test-runner/TestRunner";
import { requireUser } from "@/lib/auth";
import { durationSeconds, itemIds } from "@/lib/exam/sets";

export const metadata: Metadata = { title: "Listening test · Route Sept" };

export default async function ListeningPage() {
  const user = await requireUser();
  return (
    <TestRunner
      key={user.id}
      userId={user.id}
      questions={itemIds("L", "short").length}
      minutes={Math.round(durationSeconds("L", "short") / 60)}
    />
  );
}
