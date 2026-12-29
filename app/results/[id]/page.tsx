import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Dial } from "@/components/Dial";
import { Level } from "@/components/results/Level";
import { OpenQuestion } from "@/components/results/OpenQuestion";
import { QuestionReview } from "@/components/results/QuestionReview";
import { RepeatTest } from "@/components/results/RepeatTest";
import { getAttempt } from "@/lib/attempts/service";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Your result · Route Sept" };

export default async function ResultPage({ params, searchParams }: PageProps<"/results/[id]">) {
  const user = await requireUser();
  const attempt = await getAttempt(user.id, (await params).id);
  if (!attempt) notFound();
  // Once the time is up, a new test is no use, and the list of tests says what happens to this one.
  if (attempt.status === "running") redirect(attempt.serverNow > attempt.deadlineAt ? "/progress" : "/practice/listening");
  const mistakes = attempt.review.flatMap(({ chosen, right }, i) => (chosen === right ? [] : [i + 1]));

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-10 px-5 py-10">
      <div className="flex flex-col gap-5">
        {(await searchParams).time === "up" && (
          <p className="warning">
            <strong>Time is up.</strong> Unanswered questions count as wrong, as in the exam.
          </p>
        )}
        <div className="panel grid items-center gap-x-8 gap-y-5 p-6 sm:grid-cols-[1fr_15rem] sm:p-8">
          <div>
            <h1 className="text-5xl">
              <span className="sr-only">Your result: </span>
              {attempt.correct} of {attempt.total}
            </h1>
            <p className="mt-2 text-xl font-bold">
              <Level nclc={attempt.nclc} />
            </p>
          </div>
          <Dial needles={[{ name: "Listening", level: attempt.nclc, colour: "var(--listening)" }]} className="max-w-72 max-sm:mx-auto" />
          <p className="text-muted sm:col-span-2">
            This is an estimate, not an official score. Twelve questions give only a hint of your level. Harder
            questions count for more.
          </p>
        </div>
        <RepeatTest>
          <Link href="/progress" className="btn btn-quiet">
            Your progress
          </Link>
        </RepeatTest>
      </div>
      <section aria-labelledby="questions" className="flex flex-col gap-4">
        <h2 id="questions">Every question, explained</h2>
        {mistakes.length > 0 && (
          <nav aria-labelledby="mistakes" className="grid gap-2">
            <p id="mistakes">Questions to look at again</p>
            <div className="flex flex-wrap gap-2">
              {mistakes.map((number) => (
                <OpenQuestion key={number} number={number} />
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
