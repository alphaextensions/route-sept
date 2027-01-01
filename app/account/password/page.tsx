import type { Metadata } from "next";
import Link from "next/link";
import { CardPage } from "@/components/CardPage";
import { requireUser, verifiedUser } from "@/lib/auth";
import { hasPassword, isFreshFromLink } from "@/lib/chosen-password";
import { nextAfterPassword } from "@/lib/password-path";
import { SIGN_IN_BY_LINK } from "@/lib/sign-in-by-link";
import { createClient } from "@/lib/supabase/server";
import { AskForLink, PasswordForm } from "./PasswordForm";

const headingFor = (has: boolean, fresh: boolean) => (!has ? "Choose a password" : fresh ? "Choose a new password" : "Change your password");

/** What is asked of this learner: whether there is a password, and whether a link that was just used stands in for it. */
async function whatIsAsked(): Promise<{ has: boolean; fresh: boolean }> {
  const user = await verifiedUser();
  const { data } = await (await createClient()).auth.getSession();
  return { has: !!user && hasPassword(user), fresh: isFreshFromLink(data.session?.access_token) };
}

export async function generateMetadata(): Promise<Metadata> {
  const { has, fresh } = await whatIsAsked();
  return { title: `${headingFor(has, fresh)} · Route Sept` };
}

/** Chooses or changes the password. Also where a link leads that was not opened in the browser that signed up, before anything else. */
export default async function PasswordPage({ searchParams }: PageProps<"/account/password">) {
  const { id, email } = await requireUser();
  const { has, fresh } = await whatIsAsked();
  const query = await searchParams;
  const next = nextAfterPassword(query.next);
  return (
    <CardPage>
      <h1>{headingFor(has, fresh)}</h1>
      {query.ended !== undefined && (
        <p className="note">
          You are signed in. For your safety, we signed you out on your other devices. Your writing on those devices is still there.
        </p>
      )}
      {query.weak !== undefined && (
        <p className="warning">The password you typed at sign-up was stolen from another website, so it is not safe. Choose a different one.</p>
      )}
      {query.removed !== undefined && !has && (
        <p className="warning">We removed the old password of this account, because we could not be sure that it was yours. It no longer works.</p>
      )}
      <p className="max-w-full break-words">
        {has || !fresh ? "" : "Next time, you can sign in with it without waiting for an email. "}
        This password is for <strong>{email}</strong>.
      </p>
      {query["sign-up"] !== undefined && query.weak === undefined && (
        <p className="text-muted">
          We did not use the password you typed when you signed up. To protect you, it works only if you open the newest link, in the same
          browser, within one hour.{has ? " You already had an account. Its old password still works." : ""}
        </p>
      )}
      {has && <p>A new password signs you out on your other devices.</p>}
      {(fresh || has) && <PasswordForm learner={id} email={email} next={next} askCurrent={!fresh} isFirst={!has} />}
      {!fresh && <AskForLink learner={id} next={next} has={has} />}
      <Link href={next ?? "/account"} prefetch={false} className="link">
        {next === null ? "Back to your account" : has ? "Keep my password" : SIGN_IN_BY_LINK ? "Not now: I’ll sign in with emailed links" : "Not now. Next time I’ll press “Forgot your password?”"}
      </Link>
    </CardPage>
  );
}
