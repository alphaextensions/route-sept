import { useEffect, useRef, useState } from "react";
import { unbroken } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { checkDictation, type Mark } from "@/lib/course/answers";
import { LessonText } from "../LessonText";
import { SpeakButton, useVoice } from "../SpeakButton";
import { stepNames } from "../step-names";
import { Almost, CheckButtons, Feedback, RightAnswer, StepTitle, useMark, type TypedProps } from "./parts";

const looks: Record<Mark, string> = {
  right: "",
  accents: "font-bold underline decoration-dotted decoration-2 underline-offset-4",
  wrong: "font-bold underline decoration-2 underline-offset-4",
};
const readOut: Record<Mark, string> = { right: "", accents: " (check the accents)", wrong: " (missing or different)" };

export function Dictation({ step, answered, slipped, onSlip, onAnswer, onNext }: TypedProps<Extract<Step, { type: "dictation" }>>) {
  const voice = useVoice();
  const { mark, round, almost, check, again } = useMark(onAnswer, { answered, slipped, onSlip });
  const [typed, setTyped] = useState("");
  const [failed, setFailed] = useState(false);
  /** The learner has asked for the text. */
  const [reading, setReading] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (round) box.current!.focus();
  }, [round]);
  const { words } = checkDictation(typed, step.text);
  const play = (rate: number) => ({ lines: [{ text: step.text }], rate, onDone: (outcome: string) => setFailed(outcome === "failed") });
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!typed.trim() || mark) return;
        check(checkDictation(typed, step.text).result);
        box.current!.focus(); // to correct it; a result takes the focus itself
      }}
    >
      <StepTitle kind={stepNames.dictation}>
        <LessonText>{step.prompt}</LessonText>
      </StepTitle>
      {voice !== "no" && (
        <div className="flex flex-wrap gap-3">
          <SpeakButton {...play(0.9)} className={`max-sm:w-full ${mark ? "btn-quiet" : ""}`}>
            Play the sentence
          </SpeakButton>
          <SpeakButton {...play(0.6)} className="btn-quiet max-sm:w-full">
            Play it slowly
          </SpeakButton>
          <p role="status" className="w-full empty:sr-only">
            {failed && "The sound didn’t play. Check the volume and try again, or show the sentence below."}
          </p>
          {!reading && !mark && (
            <div>
              <button type="button" onClick={() => setReading(true)} className="link cursor-pointer text-left">
                I can’t listen right now: show the sentence
              </button>
              <p className="text-sm text-muted">Typing what you hear trains your ear, so listen whenever you can.</p>
            </div>
          )}
        </div>
      )}
      {(voice === "no" || reading) && !mark && (
        <div className="note grid gap-2">
          <p>{voice === "no" && "This device has no French voice. "}Read the sentence, then type it from memory.</p>
          <p lang="fr" className="text-lg font-bold">
            {unbroken(step.text)}
          </p>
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
          aria-invalid={almost || undefined}
          aria-describedby={almost ? "almost" : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={300}
          className="field w-full py-3 text-lg read-only:border-line"
        />
      </div>
      <Almost show={almost} counts={!answered && round === 0} />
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
