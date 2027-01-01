"use client";

import Link from "next/link";
import { PasswordField } from "@/components/PasswordField";
import { FormError } from "@/components/FormError";
import { useFormState } from "@/components/useFormState";
import { EmailField } from "../EmailField";
import { Sent } from "../Sent";
import { sendLink, signIn, type SignInState } from "./actions";

/**
 * `broken`: a link didn't sign in, so this is about a new one. "old": it is used or too old. "fault": something went wrong on our side.
 * `saved`: a new password was saved, but it couldn't sign in yet.
 */
export function SignInForm({ next, broken, saved }: { next: string; broken?: "old" | "fault"; saved?: boolean }) {
  const { state, pending, sending, form } = useFormState<SignInState>(broken ? sendLink : signIn, { email: "" });
  const query = `?next=${encodeURIComponent(next)}`;

  if (state.sent) {
    return (
      <Sent again={`/sign-in${query}`}>
        <p>If that address can receive mail, a link is on its way. Open it within one hour, on any device. No mail? Look in your spam folder.</p>
      </Sent>
    );
  }

  const email = <EmailField email={state.email} autoComplete="username" error={state.field === "email" ? state.error : undefined} />;
  const error = <FormError text={state.field ? undefined : state.error} />;
  if (broken) {
    return (
      <>
        <h1>{broken === "old" ? "This link did not work" : "We couldn’t sign you in"}</h1>
        <p>
          {broken === "old"
            ? "It may be too old or already used. A link works once, for one hour."
            : "Something went wrong on our side, and your link can’t be used again."}{" "}
          Enter your email and we’ll send a new one.
        </p>
        <form {...form} className="flex flex-col gap-3">
          <input type="hidden" name="next" value={next} />
          {email}
          {error}
          <button type="submit" disabled={pending} className="btn mt-1">
            {pending ? "Sending…" : "Send a new link"}
          </button>
        </form>
        <Link href={`/sign-in${query}`} className="link">
          Sign in with your password
        </Link>
      </>
    );
  }

  return (
    <>
      <h1>Sign in</h1>
      {saved && (
        <p role="alert" className="warning">
          Your new password is saved, but we couldn’t sign you in just now. Wait one minute, then sign in with it, or get a link.
        </p>
      )}
      <p>Fill in both fields, or only your email to get a link.</p>
      <form {...form} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        {email}
        <div className="flex flex-col">
          <PasswordField id="password" label="Password" error={state.field === "password" ? state.error : undefined} />
          <Link href={`/forgot-password${query}`} className="link self-start">
            Forgot your password?
          </Link>
        </div>
        {error}
        <button type="submit" disabled={pending} className="btn">
          {sending === "" ? "Signing in…" : "Sign in"}
        </button>
        {/* The password may stay empty for this one; the server looks at the address. */}
        <button type="submit" name="way" value="link" formNoValidate disabled={pending} className="btn btn-quiet">
          {sending === "link" ? "Sending…" : "Email me a sign-in link instead"}
        </button>
      </form>
      <p className="border-t-2 border-line pt-4">
        New here?{" "}
        <Link href={`/sign-up${query}`} className="link">
          Create an account
        </Link>
      </p>
    </>
  );
}
