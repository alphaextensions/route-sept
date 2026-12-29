import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Dial } from "@/components/Dial";
import { Level } from "@/components/results/Level";
import { LevelChart } from "@/components/results/LevelChart";
import { RepeatTest } from "@/components/results/RepeatTest";
import { listResults, settleUnfinished } from "@/lib/attempts/service";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format-date";
import { signOut } from "./actions";
import { LocalDate } from "./LocalDate";
import { Unfinished } from "./Unfinished";

export const metadata: Metadata = { title: "Your progress · Route Sept" };

/** The number in ?page=2. Anything else is the first page. */
const pageFrom = (value: string | string[] | undefined) => (typeof value === "string" && /^[1-9]\d{0,3}$/.test(value) ? Number(value) : 1);
const addressOf = (page: number) => (page === 1 ? "/progress" : `/progress?page=${page}`);

export default async function ProgressPage({ searchParams }: PageProps<"/progress">) {
  const user = await requireUser();
  const page = pageFrom((await searchParams).page);
  // First, because it may turn an old test into a result.
  const unfinished = page === 1 ? await settleUnfinished(user.id) : [];
  const { results, more } = await listResults(user.id, page);
  if (page > 1 && !results.length) redirect("/progress");
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-5 py-10">
      <div className="flex flex-col gap-5">
        <h1 className="text-4xl sm:text-5xl">Your progress</h1>
        {unfinished.length > 0 && (
          <ul className="grid gap-3">
            {unfinished.map((attempt) => (
              <Unfinished key={attempt.id} attempt={attempt} userId={user.id} />
            ))}
          </ul>
        )}
        {results.length ? (
          <>
            {page === 1 && results.length > 1 && <LevelChart results={results} />}
            <p className="text-muted">
              Your finished listening tests, newest first. Each level is an estimate, not an official score. Harder
              questions count for more, so equal results can have different levels.
            </p>
            <ul className="grid gap-3">
              {results.map(({ id, correct, total, nclc, finishedAt }) => (
                <li key={id}>
                  <Link
                    href={`/results/${id}`}
                    prefetch={false} // not a request for every row that comes into view
                    className="panel grid gap-x-4 px-5 py-4 hover:border-spruce hover:bg-soft sm:grid-cols-[1fr_auto] sm:items-center"
                  >
                    <span className="flex flex-wrap items-baseline gap-x-4">
                      <span className="font-display text-2xl font-extrabold">
                        {correct} of {total}
                      </span>
                      <span className="font-bold">
                        <Level nclc={nclc} />
                      </span>
                      <span className="w-full text-sm text-muted">
                        <LocalDate iso={finishedAt} utc={`${formatDate(finishedAt, "UTC")} UTC`} />
                      </span>
                    </span>
                    <span className="font-bold text-spruce underline underline-offset-4">See the result</span>
                  </Link>
                </li>
              ))}
            </ul>
            {(page > 1 || more) && (
              <nav aria-label="More results" className="flex flex-wrap items-center gap-x-6 gap-y-2">
                {page > 1 && <Link href={addressOf(page - 1)} prefetch={false} className="link">Newer results</Link>}
                <span className="text-muted">Page {page}</span>
                {more && <Link href={addressOf(page + 1)} prefetch={false} className="link">Older results</Link>}
              </nav>
            )}
            <RepeatTest />
          </>
        ) : (
          <div className="panel flex flex-col gap-4 p-6 sm:p-8">
            <Dial needles={[]} className="mx-auto max-w-64" />
            <p className="font-display text-2xl font-extrabold">You haven’t finished a test yet.</p>
            <p className="text-muted">
              Start with a short listening test: 12 questions, then an estimate of your level. Your results are kept here,
              on every device where you sign in.
            </p>
            <Link href="/practice/listening" className="btn sm:self-start">
              Take the listening test
            </Link>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-4 border-t border-line pt-6">
        <p className="break-words">Signed in as {user.email}</p>
        <form action={signOut}>
          <button type="submit" className="btn btn-quiet">
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
