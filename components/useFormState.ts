"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";

/**
 * `useActionState` for a form that keeps what was typed when the answer is an error: React would empty it, and a password can't come
 * back from the server. Without JavaScript the form still works. The field that the error is about gets the focus.
 */
export function useFormState<State extends { field?: string }>(send: (previous: State, form: FormData) => Promise<State>, start: Awaited<State>) {
  const [state, action, pending] = useActionState<State, FormData>(send, start);
  // An error at a field is about what was sent: it goes once that field is changed.
  const [corrected, setCorrected] = useState<State | null>(null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.field) (ref.current?.elements.namedItem(state.field) as HTMLElement | null)?.focus();
  }, [state]);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // With the button that was pressed, which can say which of two ways is meant.
    const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    if (!pending) startTransition(() => action(form));
  };
  const onInput = (event: FormEvent<HTMLFormElement>) => {
    if (state.field && (event.target as HTMLInputElement).name === state.field) setCorrected(state);
  };
  const shown = corrected === state ? { ...state, error: undefined, field: undefined } : state;
  return { state: shown, pending, form: { ref, action, onSubmit, onInput } };
}
