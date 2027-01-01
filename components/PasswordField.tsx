"use client";

import { useState } from "react";
import { strengthOf } from "@/lib/password";

/**
 * A field for a password, with a button that shows what was typed instead of a second field to type it in again. Pasting works, and
 * so do password managers. `newFor`: this is a new password, for the account with this address, and a hint says what it still needs.
 */
export function PasswordField({ id, label, error, newFor }: { id: string; label: string; error?: string; newFor?: string }) {
  const [shown, setShown] = useState(false);
  const [typed, setTyped] = useState("");
  const isNew = newFor !== undefined;
  const hint = isNew ? strengthOf(typed.normalize("NFC"), newFor.trim()).text : undefined;
  const hasHint = hint !== undefined && hint !== error;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-bold">
        {label}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          name={id}
          type={shown ? "text" : "password"}
          autoComplete={isNew ? "new-password" : "current-password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          onChange={isNew ? (event) => setTyped(event.target.value) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hasHint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined}
          className="field min-w-0 flex-1 basis-40"
        />
        <button
          type="button"
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
          className="min-h-12 cursor-pointer rounded-xl border-2 border-control px-4 font-bold text-spruce hover:bg-soft aria-pressed:bg-soft"
        >
          Show<span className="sr-only"> {label.toLowerCase()}</span>
        </button>
      </div>
      {/* Read out when the words change, not at every key. */}
      {hasHint && (
        <p id={`${id}-hint`} aria-live="polite" className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="warning">
          {error}
        </p>
      )}
    </div>
  );
}
