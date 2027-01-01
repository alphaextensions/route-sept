"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";

/**
 * `useActionState` for a form that keeps what was typed when the answer is an error: React would empty it, and a password can't come
 * back from the server. Without JavaScript the form still works. The field that an error is about gets the focus, or else
 * the error itself. `sending`: the value of the button that was pressed, "" for one without, null when nothing is on its way.
 */
export function useFormState<State extends { field?: string }>(send: (previous: State, form: FormData) => Promise<State>, start: Awaited<State>) {
  const [state, action, pending] = useActionState<State, FormData>(send, start);
  // An error at a field is about what was sent: it goes once that field is changed.
  const [corrected, setCorrected] = useState<State | null>(null);
  const [pressed, setPressed] = useState("");
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const field = state.field && (ref.current?.elements.namedItem(state.field) as HTMLElement | null);
    (field || ref.current?.querySelector<HTMLElement>("[data-form-error]"))?.focus();
  }, [state]);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // With the button that was pressed, which can say which of two ways is meant.
    const { submitter } = event.nativeEvent as SubmitEvent;
    const form = new FormData(event.currentTarget, submitter);
    if (pending) return;
    setPressed((submitter as HTMLButtonElement | null)?.value ?? "");
    startTransition(() => action(form));
  };
  const onInput = (event: FormEvent<HTMLFormElement>) => {
    if (state.field && (event.target as HTMLInputElement).name === state.field) setCorrected(state);
  };
  const shown = corrected === state ? { ...state, error: undefined, field: undefined } : state;
  return { state: shown, pending, sending: pending ? pressed : null, form: { ref, action, onSubmit, onInput } };
}
