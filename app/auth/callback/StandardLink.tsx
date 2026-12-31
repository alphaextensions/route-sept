"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * The landing of Supabase's standard email, used until our own template can be. Supabase has already spent
 * the token by now, and puts the session behind the "#", which only the browser can read. The learner still
 * presses the button, so that a link from someone else can't sign them in to that person's account unnoticed.
 */
export function StandardLink({ next }: { next: string }) {
  // Null on the server.
  const hash = useSyncExternalStore(never, () => location.hash, () => null);
  const session = new URLSearchParams(hash?.slice(1));
  const accessToken = session.get("access_token");
  const refreshToken = session.get("refresh_token");
  const expired = hash !== null && !(accessToken && refreshToken);

  useEffect(() => {
    // A new page load. The router would move on before React has taken over this page's title and tags, and leave them behind.
    if (expired) location.replace(`/sign-in?expired=1&next=${encodeURIComponent(next)}`);
  }, [expired, next]);

  if (!accessToken || !refreshToken) {
    return (
      <>
        <p role="status">Checking your link…</p>
        <noscript>
          <p>This link needs JavaScript. Turn it on and load this page again, or ask for a new link.</p>
        </noscript>
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="link">
          Go to the sign-in page
        </Link>
      </>
    );
  }
  return (
    <>
      <p>Press the button to finish signing in. This signs you out on your other devices. What you wrote there stays on them.</p>
      {/* The session must not stay behind in the browser's history. */}
      <form
        method="post"
        action="/auth/confirm"
        className="flex flex-col"
        onSubmit={() => history.replaceState(null, "", location.pathname + location.search)}
      >
        <input type="hidden" name="access_token" value={accessToken} />
        <input type="hidden" name="refresh_token" value={refreshToken} />
        <input type="hidden" name="next" value={next} />
        <button type="submit" className="btn">
          Continue to Route Sept
        </button>
      </form>
    </>
  );
}
