"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { DELETE_WORD } from "@/lib/account/settings";
import { deleteMyAccount, type DeleteState } from "./actions";
import { markLeaving } from "./forget-learner";

/** Asks twice: a first button opens the question, and only the typed word answers it. */
export function DeleteAccount({ learner }: { learner: string }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  if (open) {
    return (
      <Question
        learner={learner}
        onKeep={() => {
          flushSync(() => setOpen(false));
          opener.current!.focus();
        }}
      />
    );
  }
  return (
    <button ref={opener} type="button" onClick={() => setOpen(true)} className="btn btn-quiet max-sm:w-full">
      Delete my account
    </button>
  );
}

function Question({ learner, onKeep }: { learner: string; onKeep: () => void }) {
  const [state, action, pending] = useActionState<DeleteState, FormData>((previous, form) => {
    markLeaving(learner);
    return deleteMyAccount(previous, form);
  }, {});
  const question = useRef<HTMLHeadingElement>(null);
  const word = useRef<HTMLInputElement>(null);
  useEffect(() => question.current!.focus(), []);
  useEffect(() => {
    if (state.wordError) word.current!.focus();
  }, [state]);
  return (
    <form action={action} className="grid w-full gap-4 rounded-2xl border-2 border-maple p-5">
      <input type="hidden" name="learner" value={learner} />
      <h3 ref={question} tabIndex={-1} className="font-display text-xl font-extrabold">
        Delete your account for good?
      </h3>
      <p>
        Your progress, texts, phrases, test results and settings are deleted at once, on every device. Premium ends too. Nobody can bring
        them back, and neither can we.
      </p>
      <div className="grid justify-items-start gap-2">
        <label htmlFor="word" className="font-bold">
          To confirm, type the word {DELETE_WORD}
        </label>
        <input
          ref={word}
          id="word"
          name="word"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={state.wordError ? true : undefined}
          aria-describedby={state.wordError ? "word-error" : undefined}
          className="field w-full sm:w-60"
        />
        {state.wordError && (
          <p id="word-error" role="alert" className="warning">
            {state.wordError}
          </p>
        )}
      </div>
      {state.error && (
        <p role="alert" className="note">
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onKeep} className="btn max-sm:w-full">
          Keep my account
        </button>
        <button type="submit" disabled={pending} className="btn btn-quiet max-sm:w-full">
          {pending ? "Deleting…" : "Delete everything"}
        </button>
      </div>
    </form>
  );
}
