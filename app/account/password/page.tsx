import type { Metadata } from "next";
import Link from "next/link";
import { CardPage } from "@/components/CardPage";
import { requireUser, verifiedUser } from "@/lib/auth";
import { hasPassword, isFreshFromLink } from "@/lib/chosen-password";
import { nextAfterPassword } from "@/lib/password-path";
import { createClient } from "@/lib/supabase/server";
import { AskForLink, PasswordForm } from "./PasswordForm";

export const metadata: Metadata = { title: "Your password · Route Sept" };

/** Chooses or changes the password. Also where a link leads that was not opened in the browser that signed up, before anything else. */
export default async function PasswordPage({ searchParams }: PageProps<"/account/password">) {
  const { id, email } = await requireUser();
  const has = hasPassword((await verifiedUser())!);
  const { data } = await (await createClient()).auth.getSession();
  const fresh = isFreshFromLink(data.session?.access_token);
  const query = await searchParams;
  const next = nextAfterPassword(query.next);
  return (
    <CardPage>
      <h1>{!has ? "Choose a password" : fresh ? "Choose a new password" : "Change your password"}</h1>
      {query.ended !== undefined && (
        <p className="note">
          You are signed in. To keep your account yours alone, this time we signed it out on every other device. What you wrote there stays on it.
        </p>
      )}
      {query.weak !== undefined && (
        <p className="warning">The password you chose when you signed up is known from a leak on another site, so people try it. Choose another one.</p>
      )}
      <p className="max-w-full break-words">
        {has || !fresh ? "" : "Next time you can sign in with it, without waiting for an email. "}
        It is for your account with <strong>{email}</strong>.
      </p>
      {query["sign-up"] !== undefined && query.weak === undefined && (
        <p className="text-muted">
          The password typed at sign-up isn’t used: it counts only when our link is opened in the same browser within an hour, because anyone
          can type your address. {has ? "You had an account already, and its password still works." : ""}
        </p>
      )}
      {has && <p>A new password signs you out on your other devices.</p>}
      {(fresh || has) && <PasswordForm learner={id} email={email} next={next} askCurrent={!fresh} />}
      {!fresh && <AskForLink learner={id} next={next} has={has} />}
      <Link href={next ?? "/account"} prefetch={false} className="link">
        {next === null ? "Back to your account" : has ? "Keep my password" : "Not now: I’ll sign in with emailed links"}
      </Link>
    </CardPage>
  );
}
