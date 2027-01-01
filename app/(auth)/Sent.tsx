import type { ReactNode } from "react";

const focus = (element: HTMLElement | null) => element?.focus();

/** After a mail was asked for. `again`: the page with the empty form. */
export function Sent({ children, again }: { children: ReactNode; again: string }) {
  return (
    <>
      {/* Focused, so that a screen reader says what happened. */}
      <h1 ref={focus} tabIndex={-1}>
        Check your email
      </h1>
      {children}
      {/* A full reload, which clears the form. */}
      <a className="link" href={again}>
        Use a different email
      </a>
    </>
  );
}
