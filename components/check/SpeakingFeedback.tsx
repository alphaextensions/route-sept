import Link from "next/link";
import { unbroken } from "@/components/French";
import { SPEAKING_SECONDS, type SpeakingInput } from "@/lib/checks/types";
import type { Speech } from "@/lib/exam/speech";
import { Tips } from "./Tips";

/** Only the numbers are kept, so nobody knows why there are none. */
function tipText(speech: Speech | null, maxSeconds: number): string {
  if (!speech) return "There is no feedback for this one: nothing was recorded, or we couldn’t measure it.";
  const { seconds, pauses } = speech;
  const spoken = `You spoke for about ${seconds} of ${maxSeconds} seconds.`;
  return pauses ? `${spoken} About ${pauses} ${pauses === 1 ? "pause" : "pauses"} longer than 3 seconds.` : spoken;
}

/** The numbers of a finished speaking part, and ideas for the opinion question. */
export function SpeakingFeedback({
  speaking,
  opinion,
}: {
  speaking: SpeakingInput;
  opinion: { question: string; for: string; against: string };
}) {
  const tips = speaking.skipped
    ? null
    : (["i3", "t1"] as const).map((id, i) => (
        <span key={id}>
          <strong>Question {i + 1}:</strong> {tipText(speaking[id], SPEAKING_SECONDS[id])}
        </span>
      ));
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
