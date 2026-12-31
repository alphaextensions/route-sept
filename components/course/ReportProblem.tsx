"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, type FailureReason } from "@/components/test-runner/api";
import { SignInAgain } from "@/components/test-runner/Notice";
import { NOTE_MAX_LENGTH } from "@/lib/course/limits";

const SIGN_IN = "so we couldn’t send your report. Copy your note if you want to keep it, sign in again, then report it from this step.";
const messages: Partial<Record<FailureReason, string>> = {
  "too-many": "You have sent 10 reports in the last 24 hours, which is the most we take in a day. Please send this one tomorrow.",
  "signed-out": `You are signed out, ${SIGN_IN}`,
  "other-account": `Another account is signed in now, ${SIGN_IN}`,
  locked: "This lesson isn’t open to you any more, so we can’t take a report about it.",
  unreachable: "No connection right now, so we couldn’t send your report. Your note is still here: try again when it returns.",
};
const FAILED = "We couldn’t send your report. Your note is still here: try again in a moment.";

/** A quiet way to say that something in a step is wrong. Mount a new one for each step. */
export function ReportProblem({ onReport }: { onReport: (note: string) => Promise<"ok" | "open"> }) {
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<"ok" | "open" | null>(null);
  const [failure, setFailure] = useState<FailureReason | null>(null);
  const thanks = useRef<HTMLParagraphElement>(null);
  // The form goes away, and the button in it had the focus. Moving it here also reads the message out.
  useEffect(() => thanks.current?.focus(), [outcome]);
  async function send() {
    if (sending) return;
    setSending(true);
    setFailure(null);
    try {
      setOutcome(await onReport(note));
    } catch (error) {
      setFailure(error instanceof ApiError ? error.reason : "unreachable");
    }
    setSending(false);
  }
  return (
    <details className="text-muted">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-sm underline underline-offset-4 [&::-webkit-details-marker]:hidden">
        Report a problem with this step
      </summary>
      {outcome ? (
        <p ref={thanks} tabIndex={-1} className="note text-text">
          {outcome === "ok"
            ? "Thank you. Your report is saved, and we will look at this step."
            : "You have already reported this step, and we will look at it. This second note was not added."}
        </p>
      ) : (
        <form
          className="mt-2 grid max-w-lg gap-3 text-text"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <label htmlFor="problem">What is wrong? You can leave this empty.</label>
          <textarea
            id="problem"
            rows={3}
            value={note}
            onChange={({ target }) => setNote(target.value)}
            maxLength={NOTE_MAX_LENGTH}
            className="field w-full py-2"
          />
          <div role="status" className="empty:sr-only">
            {failure && (
              <div className="note">
                <p>{messages[failure] ?? FAILED}</p>
                {(failure === "signed-out" || failure === "other-account") && <SignInAgain />}
              </div>
            )}
          </div>
          <div>
            <button type="submit" aria-disabled={sending} className="btn btn-quiet">
              {sending ? "Sending…" : "Send the report"}
            </button>
          </div>
        </form>
      )}
    </details>
  );
}
