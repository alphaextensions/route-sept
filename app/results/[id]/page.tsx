import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { RepeatTest } from "@/components/results/RepeatTest";
import { Explanations, ShortResult, WithExtra } from "@/components/results/ShortResult";
import { getAttempt } from "@/lib/attempts/service";
import type { AttemptResult } from "@/lib/attempts/types";
import { requireUser } from "@/lib/auth";
import { noLevel } from "@/lib/exam/evidence";
import { ESTIMATE } from "@/lib/exam/level-range-text";
import { bandText, roughBand } from "@/lib/exam/rough-level";

export const metadata: Metadata = { title: "Your result · Route Sept" };

export default async function ResultPage({ params, searchParams }: PageProps<"/results/[id]">) {
  const user = await requireUser();
  const attempt = await getAttempt(user.id, (await params).id);
  if (!attempt) notFound();
  if (attempt.status === "running" && attempt.setKind === "level") redirect("/start");
  // Once the time is up, a new test is no use, and the list of tests says what happens to this one.
  if (attempt.status === "running") redirect(attempt.serverNow > attempt.deadlineAt ? "/progress" : "/practice/listening");
  if (attempt.setKind === "level") return <LevelResult attempt={attempt} />;
  return (
    <ShortResult
      attempt={attempt}
      timeUp={(await searchParams).time === "up"}
      end={
        <RepeatTest>
          <Link href="/progress" className="btn btn-quiet">
            Your progress
          </Link>
        </RepeatTest>
      }
    />
  );
}

/** The listening or reading part of an initial test. */
function LevelResult({ attempt }: { attempt: AttemptResult }) {
  const without = noLevel(attempt);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10">
      <div className="panel p-6 sm:p-8">
        <p className="font-bold text-muted">Initial test: {attempt.paper === "L" ? "listening" : "reading"}</p>
        <h1 className="mt-1 text-5xl">
          <span className="sr-only">Your result: </span>
          {attempt.correct} of {attempt.total}
        </h1>
        <p className="mt-2 text-xl font-bold">{without ? without.label : `Rough level: ${bandText[roughBand(attempt.correct)]}`}</p>
        <p className="mt-4 text-muted">
          {without ? without.reasons.join(" ") : `${ESTIMATE} Six questions give only a rough idea of your level.`}
          <WithExtra extra={attempt.extraTime} />
        </p>
      </div>
      <Explanations review={attempt.review} />
      <div className="border-t border-line pt-8">
        <Link href="/start" className="btn">
          Back to the initial test
        </Link>
      </div>
    </main>
  );
}
