import Link from "next/link";
import { unbroken, withFrench } from "@/components/French";
import { countWords } from "@/lib/exam/words";
import { writingTips, type WritingTip } from "@/lib/exam/writing-tips";
import { partPath } from "./parts";
import { Tips } from "./Tips";
import { wordsText } from "./words-text";

/** Never "you forgot": the checks only know the words in our lists. */
function tipText(tip: WritingTip): string {
  switch (tip.kind) {
    case "length":
      return `${wordsText(tip.words)}. The task asks for ${tip.min} to ${tip.max}.`;
    case "paragraphs":
      return "All in one block. Try separating your ideas.";
    case "linking":
      return "We found only simple linking words. Try « en plus », « donc » or « par contre ».";
    case "repeated":
      return `You used « ${tip.word} » ${tip.times} times.`;
    case "greeting":
      return "We didn’t find a greeting, such as « Salut ».";
    case "sign-off":
      return "We didn’t find a sign-off, such as « À bientôt ».";
  }
}

/** The submitted text with its tips, and the model answer to compare it with. */
export function WritingFeedback({
  text,
  task,
  speakingNext,
}: {
  text: string;
  task: { task: number; minWords: number; maxWords: number; modelAnswer: string };
  /** Speaking is the part to do now. */
  speakingNext: boolean;
}) {
  const { minWords, maxWords, modelAnswer } = task;
  // In TCF Canada the first writing task is always a message to someone.
  const tips = writingTips(text, { minWords, maxWords, message: task.task === 1 });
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
      <Tips tips={tips.map((tip) => withFrench(tipText(tip)))}>
        They look at the shape of your text, not the quality of your French.
      </Tips>
      <section aria-labelledby="model" className="panel p-6 sm:p-8">
        <h2 id="model" className="text-2xl">
          A model answer
        </h2>
        <p className="mt-2 text-muted">One good way to do this task, to compare with yours.</p>
        <p lang="fr" className="note mt-5 text-lg whitespace-pre-line">
          {unbroken(modelAnswer)}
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
