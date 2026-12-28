"use client";

import { useActionState } from "react";
import { sendLink, type SignInState } from "./actions";

const focus = (element: HTMLElement | null) => element?.focus();

export function SignInForm({ next, expired }: { next: string; expired: boolean }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(sendLink, { email: "" });

  if (state.sent) {
    return (
      <>
        {/* Focused, so that a screen reader says what happened. */}
        <h1 ref={focus} tabIndex={-1} className="text-2xl font-semibold">
          Check your email
        </h1>
        <p>If that address can receive mail, a sign-in link is on its way. Open it on any device to carry on.</p>
        {/* A full reload, which clears this form. */}
        <a className="flex min-h-11 items-center underline" href={`/sign-in?next=${encodeURIComponent(next)}`}>
          Use a different email
        </a>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">{expired ? "This link has expired" : "Sign in"}</h1>
      <p>
        {expired
          ? "Each link works once, and only for a while. Enter your email and we’ll send another."
          : "Enter your email and we’ll send you a link. No password needed."}
      </p>
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="next" value={next} />
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.email}
          aria-invalid={state.invalid}
          aria-describedby={state.error ? "email-error" : undefined}
          className="min-h-11 rounded border border-current px-3"
        />
        {state.error && (
          <p id="email-error" role="alert">
            {state.error}
          </p>
        )}
        <button type="submit" disabled={pending} className="min-h-11 rounded border border-current px-4 font-semibold">
          {expired ? "Send a new link" : "Email me a sign-in link"}
        </button>
      </form>
    </>
  );
}
