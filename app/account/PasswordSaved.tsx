"use client";

const focus = (element: HTMLElement | null) => element?.focus();

/** After a password was saved. Focused, so that a screen reader says it on the page that has just opened. */
export const PasswordSaved = () => (
  <p ref={focus} tabIndex={-1} className="note">
    Your password is saved. We signed you out on your other devices: use the new password there.
  </p>
);
