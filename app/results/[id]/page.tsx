import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Level } from "@/components/results/Level";
import { QuestionReview } from "@/components/results/QuestionReview";
import { getAttempt } from "@/lib/attempts/service";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Your result · Route Sept" };

export default async function ResultPage({ params, searchParams }: PageProps<"/results/[id]">) {
  const user = await requireUser();
  const attempt = await getAttempt(user.id, (await params).id);
  if (!attempt) notFound();
  if (attempt.status === "running") redirect("/practice/listening");
  const mistakes = attempt.review.flatMap(({ chosen, right }, i) => (chosen === right ? [] : [i + 1]));

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-10 px-5 py-10">
      <div className="flex flex-col gap-5">
        {(await searchParams).time === "up" && (
          <p className="warning">
            <strong>Time is up.</strong> Unanswered questions count as wrong, as in the exam.
          </p>
        )}
        <h1 className="text-5xl">
          <span className="sr-only">Your result: </span>
          {attempt.correct} of {attempt.total}
        </h1>
        <p className="text-xl font-bold">
          <Level nclc={attempt.nclc} />
        </p>
        <p className="text-muted">
          This is an estimate, not an official score. Twelve questions give only a hint of your level.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/practice/listening" className="btn">
            Take another test
          </Link>
          <Link href="/progress" className="btn btn-quiet">
            Your progress
          </Link>
        </div>
      </div>
      <section aria-labelledby="questions" className="flex flex-col gap-4">
        <h2 id="questions">Every question, explained</h2>
        {mistakes.length > 0 && (
          <nav aria-labelledby="mistakes" className="grid gap-2">
            <p id="mistakes">Questions to look at again</p>
            <div className="flex flex-wrap gap-2">
              {mistakes.map((number) => (
                <a
                  key={number}
                  href={`#question-${number}`}
                  className="grid size-11 place-items-center rounded-xl border-2 border-control font-bold text-spruce hover:bg-soft"
                >
                  {number}
                </a>
              ))}
            </div>
          </nav>
        )}
        <div className="border-t border-line">
          {attempt.review.map((item, i) => (
            <QuestionReview key={item.id} number={i + 1} item={item} />
          ))}
        </div>
      </section>
    </main>
  );
}
