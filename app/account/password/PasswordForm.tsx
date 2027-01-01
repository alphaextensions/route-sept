"use client";

import { FormError } from "@/components/FormError";
import { PasswordField } from "@/components/PasswordField";
import { useFormState } from "@/components/useFormState";
import { choosePassword, mailMeALink, type PasswordState } from "./actions";

export function PasswordForm({ learner, email, next, askCurrent, isFirst }: { learner: string; email: string; next: string | null; askCurrent: boolean; isFirst: boolean }) {
  const { state, pending, form } = useFormState<PasswordState>(choosePassword, {});
  const about = (field: PasswordState["field"]) => (state.field === field ? state.error : undefined);
  return (
    <form {...form} className="flex flex-col gap-4">
      <input type="hidden" name="learner" value={learner} />
      {next !== null && <input type="hidden" name="next" value={next} />}
      {/* Tells a password manager which account this is for. */}
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      {askCurrent && <PasswordField id="current" label="Current password" error={about("current")} />}
      <PasswordField id="password" label={isFirst ? "Password" : "New password"} newFor={email} error={about("password")} />
      <FormError text={state.field ? undefined : state.error} />
      <button type="submit" disabled={pending} className="btn">
        {pending ? "Saving…" : "Save my password"}
      </button>
    </form>
  );
}

/** A second way to prove whose account this is; the only one for somebody who has no password yet. */
export function AskForLink({ learner, next, has }: { learner: string; next: string | null; has: boolean }) {
  const { state, pending, form } = useFormState<PasswordState>(mailMeALink, {});
  return (
    <form {...form} className="flex flex-col gap-3 border-t-2 border-line pt-4">
      <input type="hidden" name="learner" value={learner} />
      {next !== null && <input type="hidden" name="next" value={next} />}
      <p>{has ? "Forgot your current password? We can email you a link." : "First, we email you a link to check that it is you."}</p>
      <FormError text={state.error} />
      <p role="status" className="note empty:sr-only">
        {state.sent && "The link is on its way. Open it to choose your password."}
      </p>
      <button type="submit" disabled={pending} className="btn btn-quiet">
        {pending ? "Sending…" : state.sent ? "Send it again" : "Email me a link"}
      </button>
    </form>
  );
}
