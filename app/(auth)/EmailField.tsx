import type { ChangeEvent } from "react";

export function EmailField({ email, error, autoComplete = "email", onChange }: { email: string; error?: string; autoComplete?: "email" | "username"; onChange?: (event: ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="email" className="font-bold">
        Email
      </label>
      <input
        id="email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={email}
        onChange={onChange}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "email-error" : undefined}
        className="field"
      />
      {error && (
        <p id="email-error" role="alert" className="warning">
          {error}
        </p>
      )}
    </div>
  );
}
