"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The button that uses an emailed link. It can be pressed only once: a second press, as people do on a phone, would find the link
 * used up. A plain form, so that it works without JavaScript. `onSend`: what else to do when it goes.
 */
export function ContinueForm({ children, onSend }: { children: ReactNode; onSend?: () => void }) {
  const [sending, setSending] = useState(false);
  const sent = useRef(false);
  useEffect(() => {
    // Back from the next page, the browser can show this one as it was left.
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      sent.current = false;
      setSending(false);
    };
    addEventListener("pageshow", back);
    return () => removeEventListener("pageshow", back);
  }, []);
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
