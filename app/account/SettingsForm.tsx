"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { localDay } from "@/components/course/api";
import { DAILY_MINUTES } from "@/lib/account/settings";
import { saveMySettings, type SettingsState } from "./actions";

export function SettingsForm({ learner, testDate, dailyMinutes }: { learner: string } & Pick<SettingsState, "testDate" | "dailyMinutes">) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(
    (previous, form) => {
      // The server can't know which day it is for the learner.
      form.set("today", localDay());
      return saveMySettings(previous, form);
    },
    { testDate, dailyMinutes },
  );
  const date = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state.dateError) date.current!.focus();
  }, [state]);
  return (
    <form
      action={action}
      onSubmit={(event) => {
        // Sent by hand: React would put the fields back to their first values once an action is done.
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        if (!pending) startTransition(() => action(form));
      }}
      className="grid gap-6"
    >
      <input type="hidden" name="learner" value={learner} />
      <div className="grid justify-items-start gap-2">
        <label htmlFor="testDate" className="font-bold">
          Exam date
        </label>
        <p id="date-help" className="text-muted">
          The day you take TCF Canada. Leave it empty if you haven’t booked yet.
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
      <fieldset className="grid gap-2">
        <legend className="font-bold">Minutes a day</legend>
        <p className="text-muted">What fits your life on a normal day. The daily page plans with it.</p>
        <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {DAILY_MINUTES.map((minutes) => (
            <label
              key={minutes}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 border-control px-4 font-bold hover:bg-soft has-checked:border-spruce has-checked:bg-soft"
            >
              <input
                type="radio"
                name="dailyMinutes"
                value={minutes}
                defaultChecked={state.dailyMinutes === String(minutes)}
                className="size-5 accent-spruce"
              />
              {minutes} min
            </label>
          ))}
        </div>
      </fieldset>
      {/* Above the button: below it, the bar at the bottom of a phone would hide them. */}
      <p role="status" className="note empty:sr-only">
        {!pending && state.saved && "Saved. Your daily page uses it from now on."}
      </p>
      {state.error && (
        <p role="alert" className="note">
          {state.error}
        </p>
      )}
      <button type="submit" aria-disabled={pending} className="btn justify-self-start max-sm:w-full">
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
