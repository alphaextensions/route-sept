import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Dial } from "@/components/Dial";
import { Level } from "@/components/results/Level";
import { NextStep } from "@/components/results/NextStep";
import { QuestionReview } from "@/components/results/QuestionReview";
import { RepeatTest } from "@/components/results/RepeatTest";
import { getAttempt } from "@/lib/attempts/service";
import type { AttemptResult } from "@/lib/attempts/types";
import { requireUser } from "@/lib/auth";
import type { ExtraTime } from "@/lib/exam/extra-time";
import { byBand } from "@/lib/exam/gaps";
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
  const nclc = attempt.nclc!; // only a level test has none

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10">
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
              <Level nclc={nclc} />
            </p>
          </div>
          <Dial needles={[{ name: "Listening", level: nclc, colour: "var(--listening)" }]} className="max-w-72 max-sm:mx-auto" />
          <p className="text-muted sm:col-span-2">
            This is an estimate, not an official score. Twelve questions give only a hint of your level. Harder
            questions count for more.<WithExtra extra={attempt.extraTime} />
          </p>
        </div>
      </div>
      <NextStep bands={byBand(attempt.review)} />
      <Explanations review={attempt.review} />
      <div className="border-t border-line pt-8">
        <RepeatTest>
          <Link href="/progress" className="btn btn-quiet">
            Your progress
          </Link>
        </RepeatTest>
      </div>
    </main>
  );
}

/** The result means a little less for the exam itself when there was more time. */
const WithExtra = ({ extra }: { extra: ExtraTime }) => extra && ` You had ${extra}% extra time.`;

/** The listening or reading part of an initial test. */
function LevelResult({ attempt }: { attempt: AttemptResult }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10">
      <div className="panel p-6 sm:p-8">
        <p className="font-bold text-muted">Initial test: {attempt.paper === "L" ? "listening" : "reading"}</p>
        <h1 className="mt-1 text-5xl">
          <span className="sr-only">Your result: </span>
          {attempt.correct} of {attempt.total}
        </h1>
        <p className="mt-2 text-xl font-bold">Rough level: {bandText[roughBand(attempt.correct)]}</p>
        <p className="mt-4 text-muted">Six questions give only a rough idea of your level.<WithExtra extra={attempt.extraTime} /></p>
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

function Explanations({ review }: Pick<AttemptResult, "review">) {
  return (
    <section aria-labelledby="questions" className="flex flex-col gap-4">
      <h2 id="questions" className="mt-4 text-2xl sm:text-3xl">Every question, explained</h2>
      <div className="grid gap-3">
        {review.map((item, i) => (
          <QuestionReview key={item.id} number={i + 1} item={item} />
        ))}
      </div>
    </section>
  );
}
