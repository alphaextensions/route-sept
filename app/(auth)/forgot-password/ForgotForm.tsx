"use client";

import Link from "next/link";
import { FormError } from "@/components/FormError";
import { useFormState } from "@/components/useFormState";
import { EmailField } from "../EmailField";
import { Sent } from "../Sent";
import type { SignInState } from "../sign-in/actions";
import { sendPasswordLink } from "./actions";

export function ForgotForm({ next }: { next: string }) {
  const { state, pending, form } = useFormState<SignInState>(sendPasswordLink, { email: "" });
  const query = `?next=${encodeURIComponent(next)}`;

  if (state.sent) {
    return (
      <Sent again={`/forgot-password${query}`}>
        <p>If there is an account for that address, a link to choose a new password is on its way. Open it within one hour. Your password stays as it is until then.</p>
        <p>
          No mail after a few minutes? Look in your spam folder. There may also be no account yet:{" "}
          <Link href={`/sign-up${query}`} className="link">
            create one
          </Link>
        </p>
      </Sent>
    );
  }

  return (
    <>
      <h1>Forgot your password?</h1>
      <p>Enter your email and we’ll send you a link to choose a new one.</p>
      <form {...form} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        <EmailField email={state.email} autoComplete="username" error={state.field === "email" ? state.error : undefined} />
        <FormError text={state.field ? undefined : state.error} />
        <button type="submit" disabled={pending} className="btn mt-1">
          {pending ? "Sending…" : "Email me a link"}
        </button>
      </form>
      <Link href={`/sign-in${query}`} className="link">
        Back to sign in
      </Link>
    </>
  );
}
