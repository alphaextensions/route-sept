"use client";

import { useContext, useEffect, useEffectEvent, useRef, type KeyboardEvent } from "react";
import { unbroken } from "@/components/French";
import type { AttemptView } from "@/lib/attempts/types";
import type { AttemptSession, SessionState } from "./attempt-session";
import { AudioPlayer } from "./AudioPlayer";
import { LETTERS, OptionList } from "./OptionList";
import { PlaceContext } from "./place";

/**
 * One question. In listening, first only its recording, then its wording and options; in reading, all of it at once.
 * Mount a new one for each question.
 */
export function QuestionScreen({
  view,
  state,
  session,
  address,
}: {
  view: AttemptView;
  state: SessionState;
  session: AttemptSession;
  address: () => string;
}) {
  const { lastButton } = useContext(PlaceContext);
  const { index, answers, heard, transcripts } = state;
  const question = view.questions[index];
  const outcome = heard[question.id];
  const reading = view.paper === "R";
  /** The question shows, and can be answered. */
  const open = reading || outcome === "played" || outcome === "failed";
  const chosen = answers[question.id];
  const last = index === view.questions.length - 1;

  const next = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const text = useRef<HTMLParagraphElement>(null);
  // Focus goes to what has just appeared, so that a screen reader reads it.
  const focusNew = useEffectEvent(() => {
    if (!open || reading) {
      scrollTo(0, 0);
      title.current!.focus({ preventScroll: true });
    } else if (outcome === "failed") message.current!.focus();
    else text.current!.focus();
  });
  useEffect(() => focusNew(), [open]);

  /** A to D choose, Enter goes to the button that leads on: there is no way back, so it takes a second press. Only while the focus is inside the question, so no other shortcut is taken. */
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!open || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Enter") {
      // A button handles Enter itself. Without an answer, going on takes the button, not a stray key.
      if ((event.target as HTMLElement).closest("button, a") || chosen === null) return;
      event.preventDefault();
      next.current!.focus();
      return;
    }
    const position = LETTERS.indexOf(event.key.toUpperCase());
    if (position < 0) return;
    const option = event.currentTarget.querySelectorAll<HTMLInputElement>("input[type=radio]")[position];
    option.focus();
    option.click();
  }

  return (
    <section
      tabIndex={-1}
      onKeyDown={onKeyDown}
      aria-labelledby="question-number"
      className="flex flex-col gap-5"
    >
      <div>
        <h1 id="question-number" ref={title} tabIndex={-1} className="text-2xl">
          Question {index + 1} of {view.questions.length}
        </h1>
        <div className="mt-3 flex gap-1" aria-hidden="true">
          {view.questions.map(({ id }, i) => (
            <span
              key={id}
              className={`h-1.5 flex-1 rounded-full ${i < index ? (reading ? "bg-reading" : "bg-listening") : i === index ? "bg-text" : "bg-line"}`}
            />
          ))}
        </div>
      </div>

      {!open && (
        <AudioPlayer
          mayPlay={() => session.mayPlay(question.id)}
          address={address}
          onStart={session.recordingStarted}
          onEnd={session.recordingEnded}
          onFail={session.recordingFailed}
        />
      )}
      {outcome === "played" && <p className="text-muted">Played. Now answer the question.</p>}
      {outcome === "failed" && (
        <div className="grid gap-3">
          <p ref={message} tabIndex={-1}>
            The recording wouldn’t play. Read the transcript instead. An answer from the text counts in your score, but not towards a
            listening level. This test then gives no listening level.
          </p>
          <div className="note" role="status">
            {question.id in transcripts ? (
              <p lang="fr" className="whitespace-pre-line">
                {transcripts[question.id]}
              </p>
            ) : (
              <p>Getting the transcript…</p>
            )}
          </div>
        </div>
      )}

      {open && (
        <>
          {question.text !== null && (
            <p lang="fr" className="note text-lg whitespace-pre-line">
              {unbroken(question.text)}
            </p>
          )}
          <h2 id="question-text" ref={text} tabIndex={-1} lang="fr" className="text-[1.375rem]">
            {question.question}
          </h2>
          <OptionList
            name={question.id}
            labelledBy="question-text"
            options={question.options}
            chosen={chosen}
            onChoose={session.answer}
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <button ref={next} type="button" onClick={session.next} className="btn max-sm:w-full sm:min-w-40">
              {last ? lastButton : "Next"}
            </button>
            {chosen === null && <p className="text-sm text-muted">No answer yet. Always guess: a blank earns nothing.</p>}
            <p className="hidden text-sm text-muted sm:pointer-fine:block">Keys: A to D to answer, then Enter twice for next.</p>
          </div>
        </>
      )}
    </section>
  );
}
