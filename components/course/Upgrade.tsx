"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { requestAccess, type RequestState } from "@/app/pricing/actions";
import { NOTE_MAX_LENGTH } from "@/lib/course/limits";
import type { Access } from "@/lib/course/requests";
import { formatDay } from "@/lib/format-date";
import { localDay } from "./api";
import { PremiumDay, RequestStatus, SIGN_IN_TO_ASK } from "./RequestStatus";

const titles: Record<Access["state"], string> = {
  premium: "You have premium",
  waiting: "Your request is waiting",
  none: "Send a request",
  declined: "The answer to your request",
  ended: "Your premium has ended",
};

/** A signed-in learner's access: the form to ask for it, or what became of the request. `testDate`: the exam to come, if known. */
export function Upgrade({ learner, access, testDate }: { learner: string; access: Access; testDate: string | null }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(access.state);
  useEffect(() => {
    // The form has just given way to what became of it. Its button had the focus.
    if (shown.current !== access.state) heading.current!.focus();
    shown.current = access.state;
  }, [access.state]);
  const askFrom = "askFrom" in access ? access.askFrom : null;
  const canAsk = "askFrom" in access && !askFrom;
  return (
    <div className="panel grid gap-5 p-6 sm:p-8">
      <h3 ref={heading} tabIndex={-1} className="font-display text-2xl font-extrabold">
        {access.state === "none" && askFrom ? "Your request is closed" : titles[access.state]}
      </h3>
      <RequestStatus access={access} />
      {access.state === "premium" && (
        <>
          <p>
            The whole course is open to you until <PremiumDay iso={access.until} />.
          </p>
          <Link href="/learn" prefetch={false} className="btn justify-self-start max-sm:w-full">
            Go to the course
          </Link>
        </>
      )}
      {access.state === "waiting" && (
        <>
          <p>There is no fixed time for it, and we don’t send an email about it, so look back here in a few days. The free module is open meanwhile.</p>
          <Link href="/learn" prefetch={false} className="btn btn-quiet justify-self-start max-sm:w-full">
            Go to the course
          </Link>
        </>
      )}
      {askFrom && (
        <>
          <p>Until then you can work through the free module, review its phrases, and take the initial test and the listening test.</p>
          <Link href="/learn" prefetch={false} className="btn justify-self-start max-sm:w-full">
            Go to the free module
          </Link>
        </>
      )}
      {canAsk && <RequestForm learner={learner} testDate={testDate} />}
    </div>
  );
}

function RequestForm({ learner, testDate }: { learner: string; testDate: string | null }) {
  const [state, action, pending] = useActionState<RequestState, FormData>(
    (previous, form) => {
      // The server can't know which day it is for the learner.
      form.set("today", localDay());
      return requestAccess(previous, form);
    },
    { note: "", testDate: "" },
  );
  const note = useRef<HTMLTextAreaElement>(null);
  const date = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state.noteError) note.current!.focus();
    else if (state.dateError) date.current!.focus();
  }, [state]);
  return (
    <form
      action={action}
      onSubmit={(event) => {
        // Sent by hand: React would empty the fields once an action is done, also when the request was refused.
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        if (!pending) startTransition(() => action(form));
      }}
      className="grid gap-6"
    >
      <input type="hidden" name="learner" value={learner} />
      <div className="grid gap-2">
        <label htmlFor="note" className="font-bold">
          Why would you like access? (optional)
        </label>
        <p id="note-help" className="text-muted">
          A sentence or two is plenty: your goal, or the skill that holds you back. Up to {NOTE_MAX_LENGTH} characters.
        </p>
        <textarea
          ref={note}
          id="note"
          name="note"
          rows={4}
          maxLength={NOTE_MAX_LENGTH}
          defaultValue={state.note}
          aria-invalid={state.noteError ? true : undefined}
          aria-describedby={`note-help${state.noteError ? " note-error" : ""}`}
          className="field w-full py-2"
        />
        {state.noteError && (
          <p id="note-error" role="alert" className="warning">
            {state.noteError}
          </p>
        )}
      </div>
      {testDate ? (
        <p>
          Your daily page plans for your exam on <strong>{formatDay(testDate, "UTC")}</strong>.{" "}
          <Link href="/account" prefetch={false} className="font-bold text-spruce underline underline-offset-4">
            Change the date on your account page
          </Link>
          .
        </p>
      ) : (
        <div className="grid justify-items-start gap-2">
          <label htmlFor="testDate" className="font-bold">
            Exam date (optional)
          </label>
          <p id="date-help" className="text-muted">
            If you have booked one. We keep it on your account, and your daily page plans with it.
          </p>
          <input
            ref={date}
            id="testDate"
            name="testDate"
            type="date"
            defaultValue={state.testDate}
            aria-invalid={state.dateError ? true : undefined}
            aria-describedby={`date-help${state.dateError ? " date-error" : ""}`}
            className="field w-full sm:w-60"
          />
          {state.dateError && (
            <p id="date-error" role="alert" className="warning">
              {state.dateError}
            </p>
          )}
        </div>
      )}
      {state.error && (
        <div role="alert" className="note">
          <p>{state.error}</p>
          {state.signIn && (
            <Link href={SIGN_IN_TO_ASK} className="link">
              Sign in again
            </Link>
          )}
        </div>
      )}
      <button type="submit" aria-disabled={pending} className="btn justify-self-start max-sm:w-full">
        {pending ? "Sending…" : "Send my request"}
      </button>
    </form>
  );
}
