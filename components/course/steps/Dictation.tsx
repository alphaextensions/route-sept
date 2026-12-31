import { useEffect, useRef, useState } from "react";
import { unbroken } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { checkDictation, type Mark } from "@/lib/course/answers";
import { LessonText } from "../LessonText";
import { SpeakButton, useVoice } from "../SpeakButton";
import { stepNames } from "../step-names";
import { CheckButtons, Feedback, RightAnswer, StepTitle, useMark, type MarkedProps } from "./parts";

const looks: Record<Mark, string> = {
  right: "",
  accents: "font-bold underline decoration-dotted decoration-2 underline-offset-4",
  wrong: "font-bold underline decoration-2 underline-offset-4",
};
const readOut: Record<Mark, string> = { right: "", accents: " (check the accents)", wrong: " (missing or different)" };

export function Dictation({ step, answered, onAnswer, onNext }: MarkedProps<Extract<Step, { type: "dictation" }>>) {
  const voice = useVoice();
  const { mark, round, check, again } = useMark(onAnswer);
  const [typed, setTyped] = useState("");
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (round) box.current!.focus();
  }, [round]);
  const { words } = checkDictation(typed, step.text);
  const silent = voice === "no" || failed;
  const play = (rate: number) => ({ lines: [{ text: step.text }], rate, onDone: (outcome: string) => setFailed(outcome === "failed") });
  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (typed.trim() && !mark) check(checkDictation(typed, step.text).result);
      }}
    >
      <StepTitle kind={stepNames.dictation}>
        <LessonText>{step.prompt}</LessonText>
      </StepTitle>
      {silent ? (
        <div className="note grid gap-2">
          <p>{failed ? "The sound didn’t play." : "This device has no French voice."} Read the sentence, then type it from memory.</p>
          <p lang="fr" className="text-lg font-bold">
            {unbroken(step.text)}
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <SpeakButton {...play(0.9)} className={`max-sm:w-full ${mark ? "btn-quiet" : ""}`}>
            Play the sentence
          </SpeakButton>
          <SpeakButton {...play(0.6)} className="btn-quiet max-sm:w-full">
            Play it slowly
          </SpeakButton>
        </div>
      )}
      <div className="grid gap-2">
        <label htmlFor="dictation" className="font-bold">
          What you hear
        </label>
        <textarea
          ref={box}
          id="dictation"
          lang="fr"
          rows={2}
          value={typed}
          onChange={({ target }) => setTyped(target.value)}
          onKeyDown={(event) => {
            // One sentence: Enter checks it, as in a line of text.
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form!.requestSubmit();
          }}
          readOnly={!!mark}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={300}
          className="field w-full py-3 text-lg read-only:border-line"
        />
      </div>
      {mark ? (
        <Feedback
          mark={mark}
          answer={<RightAnswer en={step.en}>{unbroken(step.text)}</RightAnswer>}
          onAgain={again}
          onNext={onNext}
        >
          {mark === "wrong" && words.every(({ ok }) => ok !== "wrong") && (
            <p>Every word is there, but you typed something extra. Compare your sentence with the right answer.</p>
          )}
          {words.some(({ ok }) => ok !== "right") && typed.trim() && (
            <div>
              <p className="text-sm text-muted">
                Word by word. Underlined: missing or different. Dotted line: check the accents or special letters.
              </p>
              <p className="text-lg">
                {words.map(({ word, ok }, i) => (
                  <span key={i}>
                    <span lang="fr" className={looks[ok]}>
                      {word}
                    </span>
                    <span className="sr-only">{readOut[ok]}</span>{" "}
                  </span>
                ))}
              </p>
            </div>
          )}
        </Feedback>
      ) : (
        <CheckButtons ready={!!typed.trim()} missing="Type what you hear first." answered={answered} onShow={() => check("wrong")} onNext={onNext} />
      )}
    </form>
  );
}
