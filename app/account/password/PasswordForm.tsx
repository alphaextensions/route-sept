"use client";

import { PasswordField } from "@/components/PasswordField";
import { useFormState } from "@/components/useFormState";
import { choosePassword, mailMeALink, type PasswordState } from "./actions";

const Problem = ({ text }: { text?: string }) =>
  text ? (
    <p role="alert" className="warning">
      {text}
    </p>
  ) : null;

export function PasswordForm({ learner, email, next, askCurrent }: { learner: string; email: string; next: string | null; askCurrent: boolean }) {
  const { state, pending, form } = useFormState<PasswordState>(choosePassword, {});
  const about = (field: PasswordState["field"]) => (state.field === field ? state.error : undefined);
  return (
    <form {...form} className="flex flex-col gap-4">
      <input type="hidden" name="learner" value={learner} />
      {next !== null && <input type="hidden" name="next" value={next} />}
      {/* Tells a password manager which account this is for. */}
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      {askCurrent && <PasswordField id="current" label="Current password" error={about("current")} />}
      <PasswordField id="password" label="New password" newFor={email} error={about("password")} />
      <Problem text={state.field ? undefined : state.error} />
      <button type="submit" disabled={pending} className="btn">
        Save my password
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
      <p>{has ? "Forgot your current password? A link to your email works too." : "First we send a link to your email, to be sure that it’s you."}</p>
      <Problem text={state.error} />
      <p role="status" className="note empty:sr-only">
        {state.sent && "The link is on its way. Open it, and choose your new password there."}
      </p>
      <button type="submit" disabled={pending} className="btn btn-quiet">
        {state.sent ? "Send it again" : "Email me a link"}
      </button>
    </form>
  );
}
