"use client";

import Link from "next/link";
import { useState } from "react";
import { PasswordField } from "@/components/PasswordField";
import { useFormState } from "@/components/useFormState";
import { EmailField, FormError } from "../EmailField";
import { Sent } from "../Sent";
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
        <p>If that address can receive mail, a link is on its way. Open it within an hour to confirm the address and go on.</p>
        <p>
          <strong>Open it in this browser</strong> and your password is set. In another browser, or on another device, the link works too, but
          we ask you to choose your password again there, because we can’t tell who typed the first one.
        </p>
      </Sent>
    );
  }

  return (
    <>
      <h1>Create an account</h1>
      <p>Your results are saved, and you can go on with them on another device. It’s free.</p>
      <form {...form} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        <EmailField email={state.email} onChange={(event) => setEmail(event.target.value)} error={state.field === "email" ? state.error : undefined} />
        <PasswordField id="password" label="Password" newFor={email} error={state.field === "password" ? state.error : undefined} />
        <FormError text={state.field ? undefined : state.error} />
        <button type="submit" disabled={pending} className="btn mt-1">
          Create my account
        </button>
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
