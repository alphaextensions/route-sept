"use client";

import Link from "next/link";
import { PasswordField } from "@/components/PasswordField";
import { useFormState } from "@/components/useFormState";
import { EmailField, FormError } from "../EmailField";
import { Sent } from "../Sent";
import { sendLink, signIn, type SignInState } from "./actions";

/** `expired`: a link didn't work any more, so this is about a new one. */
export function SignInForm({ next, expired }: { next: string; expired: boolean }) {
  const { state, pending, form } = useFormState<SignInState>(expired ? sendLink : signIn, { email: "" });
  const query = `?next=${encodeURIComponent(next)}`;

  if (state.sent) {
    return (
      <Sent again={`/sign-in${query}`}>
        <p>If that address can receive mail, a sign-in link is on its way. Open it on any device to carry on.</p>
      </Sent>
    );
  }

  const email = <EmailField email={state.email} autoComplete="username" error={state.field === "email" ? state.error : undefined} />;
  const error = <FormError text={state.field ? undefined : state.error} />;
  if (expired) {
    return (
      <>
        <h1>This link has expired</h1>
        <p>Each link works once, and only for a while. Enter your email and we’ll send another.</p>
        <form {...form} className="flex flex-col gap-3">
          <input type="hidden" name="next" value={next} />
          {email}
          {error}
          <button type="submit" disabled={pending} className="btn mt-1">
            Send a new link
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
          Sign in
        </button>
        {/* The password may stay empty for this one; the server looks at the address. */}
        <button type="submit" name="way" value="link" formNoValidate disabled={pending} className="btn btn-quiet">
          Email me a sign-in link instead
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
