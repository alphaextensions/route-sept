import Link from "next/link";
import type { ReactNode } from "react";
import { unbroken, withFrench } from "@/components/French";
import { LessonText } from "@/components/course/LessonText";
import { PhraseList } from "@/components/course/PhraseList";
import { stepNames } from "@/components/course/step-names";
import { isMarked, type Step } from "@/content/course/steps";
import { lessonName, lessonPath } from "@/lib/admin/lessons";
import type { StepResult } from "@/lib/admin/service";
import { ENOUGH_ANSWERS } from "@/lib/admin/settings";
import { languagesOf } from "@/lib/course/language";
import { count, percent } from "./parts";

const French = ({ children }: { children: string }) => (
  <p lang="fr" className="note whitespace-pre-line">
    {unbroken(children)}
  </p>
);
const Row = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt className="text-sm text-muted">{name}</dt>
    <dd>{children}</dd>
  </div>
);
/** Text that can be in either language, such as an option. */
const inLanguage = (text: string, language: "fr" | "en") =>
  language === "fr" ? <span lang="fr">{unbroken(text)}</span> : <span>{withFrench(text)}</span>;

function Options({ options, answer }: { options: string[]; answer: number }) {
  const languages = languagesOf(options);
  return (
    <ul className="grid gap-2">
      {options.map((option, i) => (
        <li key={option} className={`rounded-xl border-2 px-3.5 py-2 ${i === answer ? "border-spruce bg-soft" : "border-line"}`}>
          {inLanguage(option, languages[i])}
          {i === answer && <span className="block text-sm font-bold text-spruce">Right answer</span>}
        </li>
      ))}
    </ul>
  );
}

const Question = ({ text }: { text: string }) => <p className="font-bold">{inLanguage(text, languagesOf([text])[0])}</p>;
const Prompt = ({ children }: { children: string }) => (
  <p className="font-bold">
    <LessonText>{children}</LessonText>
  </p>
);
const Texts = ({ items }: { items: string[] }) => (
  <ul className="grid list-disc gap-1 pl-5">
    {items.map((item) => (
      <li key={item}>
        <LessonText>{item}</LessonText>
      </li>
    ))}
  </ul>
);

function Body({ step }: { step: Step }) {
  switch (step.type) {
    case "explain":
    case "tip":
      return (
        <>
          <Prompt>{step.title}</Prompt>
          {step.body.map((text) => (
            <p key={text}>
              <LessonText>{text}</LessonText>
            </p>
          ))}
          {step.type === "explain" && !!step.examples?.length && <PhraseList phrases={step.examples} />}
        </>
      );
    case "choice":
      return (
        <>
          <Prompt>{step.prompt}</Prompt>
          {step.context && <French>{step.context}</French>}
          <Options options={step.options} answer={step.answer} />
        </>
      );
    case "gap": {
      const [before, afterGap] = step.sentence.split("___");
      return (
        <>
          <Prompt>{step.prompt}</Prompt>
          <p lang="fr" className="note">
            {unbroken(before)}
            <mark>{step.answers[0]}</mark>
            {unbroken(afterGap)}
          </p>
          <dl className="grid gap-2">
            <Row name="Accepted answers">
              <span lang="fr">{step.answers.join(" / ")}</span>
            </Row>
            {step.hint && (
              <Row name="Hint">
                <LessonText>{step.hint}</LessonText>
              </Row>
            )}
          </dl>
        </>
      );
    }
    case "order":
      return (
        <>
          <Prompt>{step.prompt}</Prompt>
          <dl className="grid gap-2">
            <Row name="Right order">
              <span lang="fr" className="font-bold">
                {step.words.join(" / ")}
              </span>
            </Row>
            <Row name="In English">{step.en}</Row>
          </dl>
        </>
      );
    case "match": {
      const [left, right] = [languagesOf(step.pairs.map((pair) => pair.left)), languagesOf(step.pairs.map((pair) => pair.right))];
      return (
        <>
          <Prompt>{step.prompt}</Prompt>
          <ul className="divide-y-2 divide-line">
            {step.pairs.map((pair, i) => (
              <li key={pair.left} className="grid gap-x-6 py-2 sm:grid-cols-2">
                <strong>{inLanguage(pair.left, left[i])}</strong> {inLanguage(pair.right, right[i])}
              </li>
            ))}
          </ul>
        </>
      );
    }
    case "dictation":
      return (
        <>
          <Prompt>{step.prompt}</Prompt>
          <French>{step.text}</French>
          <p>{step.en}</p>
        </>
      );
    case "listen":
      return (
        <>
          <div className="note grid gap-2">
            {step.script.map(({ voice, text }, i) => (
              <p key={i}>
                <span className="block text-sm text-muted">{voice === "F" ? "Woman" : "Man"}</span>
                <span lang="fr" className="whitespace-pre-line">
                  {unbroken(text)}
                </span>
              </p>
            ))}
          </div>
          <Question text={step.question} />
          <Options options={step.options} answer={step.answer} />
        </>
      );
    case "read":
      return (
        <>
          <p className="text-muted">{step.kind}</p>
          <French>{step.text}</French>
          <Question text={step.question} />
          <Options options={step.options} answer={step.answer} />
        </>
      );
    case "write":
      return (
        <>
          <p className="text-muted">
            Task {step.task}, {step.minWords} to {step.maxWords} words
          </p>
          <French>{step.prompt}</French>
          <h4 className="font-bold">Checklist</h4>
          <Texts items={step.checklist} />
          <h4 className="font-bold">Model answer</h4>
          <French>{step.modelAnswer}</French>
        </>
      );
    case "speak":
      return (
        <>
          <p className="text-muted">
            Task {step.task}, {step.prepSeconds} seconds to prepare, {step.seconds} seconds to speak
          </p>
          <French>{step.prompt}</French>
          {step.questions && (
            <>
              <h4 className="font-bold">{step.task === 2 ? "The examiner’s replies" : "The examiner’s questions"}</h4>
              <ol className="grid list-decimal gap-1 pl-5">
                {step.questions.map(({ text, seconds }) => (
                  <li key={text}>
                    <span lang="fr">{unbroken(text)}</span> <span className="text-muted">({seconds} seconds)</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          {step.replies && (
            <>
              <h4 className="font-bold">The examiner’s replies</h4>
              <ol lang="fr" className="grid list-decimal gap-1 pl-5">
                {step.replies.map((reply) => (
                  <li key={reply}>{unbroken(reply)}</li>
                ))}
              </ol>
            </>
          )}
          {step.interruptions && (
            <>
              <h4 className="font-bold">The examiner cuts in</h4>
              <ol className="grid list-decimal gap-1 pl-5">
                {step.interruptions.map(({ text, at }) => (
                  <li key={at}>
                    <span lang="fr">{unbroken(text)}</span> <span className="text-muted">(at {at} seconds)</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          <h4 className="font-bold">Ideas</h4>
          <Texts items={step.ideas} />
          {step.checklist && (
            <>
              <h4 className="font-bold">Checklist</h4>
              <Texts items={step.checklist} />
            </>
          )}
          <h4 className="font-bold">Model answer</h4>
          <French>{step.modelAnswer}</French>
        </>
      );
  }
}

function resultText({ answered, firstRight }: StepResult): ReactNode {
  const text = `${percent(firstRight, answered)} right first time, of ${count(answered, "learner")}`;
  if (answered < ENOUGH_ANSWERS || firstRight * 2 >= answered) return text;
  return (
    <>
      {text}. <strong className="text-maple">Look at this one: most get it wrong at first.</strong>
    </>
  );
}

/** One step of a lesson as its file has it, with the answer, for whoever proofreads the course. */
export function StepPreview({ step, number, result, openReports }: { step: Step; number: number; result?: StepResult; openReports: number }) {
  return (
    <li id={`step-${step.id}`} className="panel grid gap-4 p-5 target:border-spruce sm:p-6">
      <div>
        <h3 className="font-display text-lg font-extrabold">
          {number}. {stepNames[step.type]}
        </h3>
        <p className="text-sm text-muted">Step {step.id}</p>
        {isMarked(step) && step.lesson && (
          <Link href={lessonPath(step.lesson)} prefetch={false} className="link">
            <span>Tests {withFrench(lessonName(step.lesson))}</span>
          </Link>
        )}
        {isMarked(step) && <p className="text-sm">{result ? resultText(result) : "Nobody has answered it yet"}</p>}
        {openReports > 0 && (
          <Link href="/admin/reports" prefetch={false} className="link">
            {count(openReports, "open report")}
          </Link>
        )}
      </div>
      <Body step={step} />
      {"why" in step && step.why && (
        <div>
          <h4 className="font-bold">Why</h4>
          <p>
            <LessonText>{step.why}</LessonText>
          </p>
        </div>
      )}
    </li>
  );
}
