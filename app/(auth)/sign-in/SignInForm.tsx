"use client";

import Link from "next/link";
import { PasswordField } from "@/components/PasswordField";
import { FormError } from "@/components/FormError";
import { useFormState } from "@/components/useFormState";
import { SIGN_IN_BY_LINK } from "@/lib/sign-in-by-link";
import { EmailField } from "../EmailField";
import { sendPasswordLink } from "../forgot-password/actions";
import { ResetSent } from "../forgot-password/ResetSent";
import { Sent } from "../Sent";
import { sendLink, signIn, type SignInState } from "./actions";

/** What has become of the password, when a link failed on our side. */
const LOST = {
  "not-set": "The password you typed at sign-up was not saved. After you open the new link, you can choose one.",
  unsure: "We can’t tell whether the password you typed at sign-up was saved. After you open the new link, you can choose one again.",
  removed: "The old password of this account may no longer work. After you open the new link, you can choose a new one.",
};

/**
 * `broken`: a link didn't sign in, so this is about a new one. "old": it is used or too old. "fault": something went wrong on our side.
 * Without sign-in links, the new one is for choosing a password, and signs in as well.
 * `lost`: what to say about the password then.
 * `saved`: a new password was saved, but it couldn't sign in yet.
 */
export function SignInForm({ next, broken, lost, saved }: { next: string; broken?: "old" | "fault"; lost?: keyof typeof LOST; saved?: boolean }) {
  const { state, pending, sending, form } = useFormState<SignInState>(!broken ? signIn : SIGN_IN_BY_LINK ? sendLink : sendPasswordLink, { email: "" });
  const query = `?next=${encodeURIComponent(next)}`;

  if (state.sent && !SIGN_IN_BY_LINK) return <ResetSent next={next} again={`/sign-in${query}`} />;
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
          {SIGN_IN_BY_LINK ? "Enter your email and we’ll send a new one." : "Enter your email and we’ll send a new one. It lets you choose a password and signs you in."}
        </p>
        {broken === "fault" && lost && <p className="warning">{LOST[lost]}</p>}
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
          Your new password is saved, but we couldn’t sign you in just now. Wait one minute, then sign in with it. If that does not work, press “Forgot your password?”.
        </p>
      )}
      <p>{SIGN_IN_BY_LINK ? "Fill in both fields, or only your email to get a link." : "No password yet? If you have an account, press “Forgot your password?” to choose one."}</p>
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
        {SIGN_IN_BY_LINK && (
          /* The password may stay empty for this one; the server looks at the address. */
          <button type="submit" name="way" value="link" formNoValidate disabled={pending} className="btn btn-quiet">
            {sending === "link" ? "Sending…" : "Email me a sign-in link instead"}
          </button>
        )}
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
