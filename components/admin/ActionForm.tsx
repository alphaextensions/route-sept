"use client";

import { unstable_rethrow } from "next/navigation";
import { startTransition, useActionState, useId, useRef, useState } from "react";
import type { ActionState } from "@/app/admin/actions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { MONTHS_WITHOUT_DATE } from "@/lib/admin/settings";
import { NOTE_MAX_LENGTH } from "@/lib/course/limits";
import { useTell } from "./Notices";

type Button = {
  label: string;
  /** Sent as `answer`, when the form has more than one button. */
  answer?: string;
  quiet?: boolean;
  /** Asked before it is done. */
  ask?: { title: string; text: string; stay: string };
};

/** The last moment of a chosen day, for whoever chose it. Not a date: as it is, for the server to refuse. */
function endOfDay(day: string): string {
  const end = new Date(`${day}T23:59:59`);
  return Number.isNaN(end.getTime()) ? day : end.toISOString();
}

/** One staff action: its fields, its buttons and what came of it. */
export function ActionForm({
  name,
  action,
  fields,
  endDate = false,
  noteLabel,
  buttons,
}: {
  /** What the form is for, for a screen reader: a list has many of them. */
  name: string;
  action: (previous: ActionState, form: FormData) => Promise<ActionState>;
  /** Sent along: what the action is about. */
  fields: Record<string, string | number>;
  endDate?: boolean;
  noteLabel: string;
  buttons: Button[];
}) {
  const id = useId();
  const tell = useTell();
  const element = useRef<HTMLFormElement>(null);
  const date = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState<Button | null>(null);
  const [state, run, pending] = useActionState<ActionState, FormData>(async (previous, form) => {
    let next: ActionState;
    try {
      next = await action(previous, form);
    } catch (error) {
      unstable_rethrow(error); // "not found", for someone who isn't staff any more
      return { error: "We couldn’t reach the server. Load the page again to see whether it was done." };
    }
    if (next.done) {
      element.current?.reset();
      tell(next.done);
    }
    if (next.dateError) date.current?.focus();
    return next;
  }, {});

  function send({ answer }: Button) {
    const form = new FormData(element.current!);
    if (answer) form.set("answer", answer);
    const day = String(form.get("day") ?? "");
    if (day) form.set("until", endOfDay(day));
    startTransition(() => run(form));
  }

  return (
    <form
      ref={element}
      // Sent by hand: React would empty the fields after a mistake too.
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const pressed = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("data-button");
        const button = buttons[Number(pressed ?? 0)];
        if (button.ask) setAsking(button);
        else send(button);
      }}
    >
      <fieldset className="grid gap-4">
        <legend className="sr-only">{name}</legend>
        {Object.entries(fields).map(([key, value]) => (
          <input key={key} type="hidden" name={key} value={value} />
        ))}
        <div className="grid items-start gap-4 sm:grid-cols-[14rem_minmax(0,1fr)]">
          {endDate && (
            <div className="grid gap-1">
              <label htmlFor={`${id}-day`} className="font-bold">
                Last day of premium
              </label>
              <input
                ref={date}
                id={`${id}-day`}
                name="day"
                type="date"
                aria-invalid={state.dateError ? true : undefined}
                aria-describedby={`${id}-day-help${state.dateError ? ` ${id}-day-error` : ""}`}
                className="field w-full"
              />
              <p id={`${id}-day-help`} className="text-sm text-muted">
                Empty: {MONTHS_WITHOUT_DATE} months from now.
              </p>
            </div>
          )}
          <div className={`grid gap-1 ${endDate ? "" : "sm:col-span-2"}`}>
            <label htmlFor={`${id}-note`} className="font-bold">
              {noteLabel}
            </label>
            <input id={`${id}-note`} name="note" maxLength={NOTE_MAX_LENGTH} autoComplete="off" aria-describedby={`${id}-note-help`} className="field w-full" />
            <p id={`${id}-note-help`} className="text-sm text-muted">
              Only staff see it. It stays in the audit for good, so leave out names and contact details.
            </p>
          </div>
        </div>
        {state.dateError && (
          <p id={`${id}-day-error`} role="alert" className="warning">
            {state.dateError}
          </p>
        )}
        {state.error && (
          <p role="alert" className="warning">
            {state.error}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          {buttons.map(({ label, quiet }, i) => (
            <button key={label} type="submit" data-button={i} aria-disabled={pending} className={`btn min-h-11 px-5 ${quiet ? "btn-quiet" : ""}`}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      {asking?.ask && (
        <ConfirmDialog
          title={asking.ask.title}
          stay={asking.ask.stay}
          goOn={asking.label}
          onStay={() => setAsking(null)}
          onGoOn={() => {
            setAsking(null);
            send(asking);
          }}
        >
          <p className="mt-3 wrap-anywhere">{asking.ask.text}</p>
        </ConfirmDialog>
      )}
    </form>
  );
}
