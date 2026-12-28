import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAttempt } from "@/lib/attempts/service";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Your result · Route Sept" };

const levelName = (nclc: number) => (nclc < 4 ? "below 4" : nclc >= 10 ? "10+" : String(nclc));

export default async function ResultPage({ params, searchParams }: PageProps<"/results/[id]">) {
  const user = await requireUser();
  const attempt = await getAttempt(user.id, (await params).id);
  if (!attempt) notFound();
  if (attempt.status === "running") redirect("/practice/listening");

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-5 px-5 py-10">
      {(await searchParams).time === "up" && (
        <p className="warning">
          <strong>Time is up.</strong> Unanswered questions count as wrong, as in the exam.
        </p>
      )}
      <h1 className="text-5xl">
        <span className="sr-only">Your result: </span>
        {attempt.correct} of {attempt.total}
      </h1>
      <p className="text-xl font-bold">Roughly NCLC {levelName(attempt.nclc)}</p>
      <p className="text-muted">
        This is an estimate, not an official score. {attempt.total} questions give only a hint of your level.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/practice/listening" className="btn">
          Take another test
        </Link>
        <Link href="/progress" className="btn btn-quiet">
          Your progress
        </Link>
      </div>
    </main>
  );
}
