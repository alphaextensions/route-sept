import type { Metadata } from "next";
import { redirect } from "next/navigation";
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
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Almost there</h1>
      {retry === undefined ? (
        <p>Press the button to finish signing in.</p>
      ) : (
        <p role="alert">We couldn’t sign you in just now. Please try again in a moment.</p>
      )}
      {/* A plain form, so that it works without JavaScript. */}
      <form method="post" action="/auth/confirm" className="flex flex-col">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="from" value={link} />
        <button type="submit" className="min-h-11 rounded border border-current px-4 font-semibold">
          Continue to Route Sept
        </button>
      </form>
    </main>
  );
}
