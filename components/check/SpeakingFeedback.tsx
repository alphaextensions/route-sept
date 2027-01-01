import Link from "next/link";
import { unbroken } from "@/components/French";
import type { SpeakingInput } from "@/lib/checks/types";
import { tipsForSpeaking } from "./tip-text";
import { Tips } from "./Tips";

/** The numbers of a finished speaking part, and ideas for the opinion question. */
export function SpeakingFeedback({
  speaking,
  opinion,
}: {
  speaking: SpeakingInput;
  opinion: { question: string; for: string; against: string };
}) {
  const tips = speaking.skipped ? null : tipsForSpeaking(speaking);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-10">
      <div className="panel p-6 sm:p-8">
        <p className="font-bold text-muted">Initial test: speaking</p>
        <h1 tabIndex={-1} className="mt-1 text-4xl sm:text-5xl">
          Your speaking
        </h1>
        <p className="mt-2 text-xl font-bold">{tips ? "Not scored" : "Skipped"}</p>
        {!tips && <p className="mt-3">You skipped this part, so there is no feedback.</p>}
      </div>
      {tips && <Tips tips={tips}>They look at how long you spoke, not the quality of your French.</Tips>}
      <section aria-labelledby="ideas" className="panel p-6 sm:p-8">
        <h2 id="ideas" className="text-2xl">
          Ideas for question 2
        </h2>
        <p lang="fr" className="mt-3 text-lg">
          {unbroken(opinion.question)}
        </p>
        <dl className="mt-5 grid gap-3 text-lg sm:grid-cols-2">
          <div className="note">
            <dt className="font-bold">For</dt>
            <dd lang="fr">{unbroken(opinion.for)}</dd>
          </div>
          <div className="note">
            <dt className="font-bold">Against</dt>
            <dd lang="fr">{unbroken(opinion.against)}</dd>
          </div>
        </dl>
      </section>
      <div className="grid sm:justify-start">
        <Link href="/start" className="btn">
          See my result
        </Link>
      </div>
    </main>
  );
}
