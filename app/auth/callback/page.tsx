import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CardPage } from "@/components/CardPage";
import { nextFromLink } from "@/lib/next-path";

export const metadata: Metadata = { title: "Continue · Route Sept" };

/**
 * Where the emailed link lands. Opening it checks nothing, because mail scanners open links
 * and the token works only once. Pressing the button does (app/auth/confirm).
 */
export default async function CallbackPage({ searchParams }: PageProps<"/auth/callback">) {
  const { token_hash: tokenHash, type, from, retry } = await searchParams;
  const link = typeof from === "string" ? from : "";
  if (typeof tokenHash !== "string" || !tokenHash || type !== "email") {
    redirect(`/sign-in?expired=1&next=${encodeURIComponent(nextFromLink(link))}`);
  }

  return (
    <CardPage>
      <h1>Almost there</h1>
      {retry === undefined ? (
        <p>Press the button to finish signing in.</p>
      ) : (
        <p role="alert" className="warning">We couldn’t sign you in just now. Please try again in a moment.</p>
      )}
      {/* A plain form, so that it works without JavaScript. */}
      <form method="post" action="/auth/confirm" className="flex flex-col">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="from" value={link} />
        <button type="submit" className="btn">
          Continue to Route Sept
        </button>
      </form>
    </CardPage>
  );
}
