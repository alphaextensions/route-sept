import Link from "next/link";
import { unbroken } from "@/components/French";
import { countWords } from "@/lib/exam/words";
import { partPath } from "./parts";
import { passedChecks, tipsForWriting, WRITING_CHECKS_LIMIT, type TaskLimits } from "./tip-text";
import { Tips } from "./Tips";
import { wordsText } from "./words-text";

/** The submitted text with its tips, and the model answer to compare it with. */
export function WritingFeedback({
  text,
  task,
  speakingNext,
}: {
  text: string;
  task: TaskLimits & { modelAnswer: string };
  /** Speaking is the part to do now. */
  speakingNext: boolean;
}) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-10">
      <div className="panel p-6 sm:p-8">
        <p className="font-bold text-muted">Initial test: writing</p>
        <h1 tabIndex={-1} className="mt-1 text-4xl sm:text-5xl">
          Your text
        </h1>
        <p className="mt-2 text-xl font-bold">Not scored</p>
        {text.trim() ? (
          <>
            <p lang="fr" className="note mt-5 text-lg wrap-anywhere whitespace-pre-wrap">
              {text}
            </p>
            <p className="mt-3 text-muted">{wordsText(countWords(text))}. It can’t be changed any more.</p>
          </>
        ) : (
          <p className="mt-5">You finished without writing anything.</p>
        )}
      </div>
      <Tips tips={tipsForWriting(text, task)} passed={passedChecks(text, task)}>
        {WRITING_CHECKS_LIMIT}
      </Tips>
      <section aria-labelledby="model" className="panel p-6 sm:p-8">
        <h2 id="model" className="text-2xl">
          A model answer
        </h2>
        <p className="mt-2 text-muted">One good way to do this task, to compare with yours.</p>
        <p lang="fr" className="note mt-5 text-lg whitespace-pre-line">
          {unbroken(task.modelAnswer)}
        </p>
      </section>
      <div className="grid sm:justify-start">
        <Link href={speakingNext ? partPath("speaking") : "/start"} className="btn">
          {speakingNext ? "Go on to speaking" : "Back to the initial test"}
        </Link>
      </div>
    </main>
  );
}
