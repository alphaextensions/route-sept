"use client";

import Link from "next/link";
import { useState } from "react";
import { PasswordField } from "@/components/PasswordField";
import { FormError } from "@/components/FormError";
import { useFormState } from "@/components/useFormState";
import { EmailField } from "../EmailField";
import { Sent } from "../Sent";
import { WhyAccount } from "../WhyAccount";
import type { SignInState } from "../sign-in/actions";
import { signUp } from "./actions";

export function SignUpForm({ next }: { next: string }) {
  const { state, pending, form } = useFormState<SignInState>(signUp, { email: "" });
  // The hint refuses the address as a password.
  const [email, setEmail] = useState("");
  const query = `?next=${encodeURIComponent(next)}`;

  if (state.sent) {
    return (
      <Sent again={`/sign-up${query}`}>
        <p>If that address can receive mail, a link is on its way. Open it within one hour. No mail? Look in your spam folder.</p>
        <p>
          <strong>Open the link in this browser</strong> to use the password you just typed. If it opens somewhere else (another device, or a
          window inside your mail app), it still works, but you choose your password again.
        </p>
      </Sent>
    );
  }

  return (
    <>
      <h1>Create an account</h1>
      <p>Save your results and continue on any device. It’s free. Fill in both fields.</p>
      <WhyAccount next={next} />
      <form {...form} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        <EmailField email={state.email} onChange={(event) => setEmail(event.target.value)} error={state.field === "email" ? state.error : undefined} />
        <PasswordField id="password" label="Password" newFor={email} error={state.field === "password" ? state.error : undefined} />
        <FormError text={state.field ? undefined : state.error} />
        <button type="submit" disabled={pending} className="btn mt-1">
          {pending ? "Sending…" : "Create my account"}
        </button>
        <p className="text-sm">
          By creating an account you agree to the{" "}
          <Link href="/terms" className="link">
            terms of use
          </Link>
          . The{" "}
          <Link href="/privacy" className="link">
            privacy policy
          </Link>{" "}
          says what we store about you.
        </p>
      </form>
      <p className="border-t-2 border-line pt-4">
        Have an account already?{" "}
        <Link href={`/sign-in${query}`} className="link">
          Sign in
        </Link>
      </p>
    </>
  );
}
