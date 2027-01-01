"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Longer than it takes to sign in, also when Supabase is slow: a second press then would find the link used up. */
const DEAD_MS = 30_000;

/**
 * The button that uses an emailed link. It can be pressed only once: a second press, as people do on a phone, would find the link
 * used up. If this page is still here after a while, the press came to nothing (no network, or stopped), and it can be pressed again. A plain form, so that it works without JavaScript. `onSend`: what else to do when it goes.
 */
export function ContinueForm({ children, onSend }: { children: ReactNode; onSend?: () => void }) {
  const [sending, setSending] = useState(false);
  const sent = useRef(false);
  useEffect(() => {
    if (!sending) return;
    const again = () => {
      sent.current = false;
      setSending(false);
    };
    const timer = setTimeout(again, DEAD_MS);
    // Back from the next page, the browser can show this one as it was left.
    const back = (event: PageTransitionEvent) => event.persisted && again();
    addEventListener("pageshow", back);
    return () => {
      clearTimeout(timer);
      removeEventListener("pageshow", back);
    };
  }, [sending]);
  return (
    <form
      method="post"
      action="/auth/confirm"
      className="flex flex-col"
      onSubmit={(event) => {
        if (sent.current) return event.preventDefault();
        sent.current = true;
        setSending(true);
        onSend?.();
      }}
    >
      {children}
      <button type="submit" aria-disabled={sending} className="btn aria-disabled:opacity-60">
        {sending ? "One moment…" : "Continue to Route Sept"}
      </button>
    </form>
  );
}
