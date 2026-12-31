"use client";

import { useState } from "react";
import { NOTE_MAX_LENGTH } from "@/lib/course/limits";

/** A quiet way to say that something in a step is wrong. Mount a new one for each step. */
export function ReportProblem({ onReport }: { onReport: (note: string) => Promise<void> }) {
  const [note, setNote] = useState("");
  const [state, setState] = useState<"open" | "sending" | "sent" | "failed">("open");
  async function send() {
    if (state === "sending") return;
    setState("sending");
    try {
      await onReport(note);
      setState("sent");
    } catch {
      setState("failed");
    }
  }
  return (
    <details className="text-muted">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-sm underline underline-offset-4 [&::-webkit-details-marker]:hidden">
        Report a problem with this step
      </summary>
      <div role="status" className="empty:sr-only">
        {state === "sent" && <p className="note text-text">Thank you. Your report is saved, and we will look at this step.</p>}
        {state === "failed" && <p className="note text-text">We couldn’t send your report. Your note is still here: try again in a moment.</p>}
      </div>
      {state !== "sent" && (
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
          <div>
            <button type="submit" aria-disabled={state === "sending"} className="btn btn-quiet">
              {state === "sending" ? "Sending…" : "Send the report"}
            </button>
          </div>
        </form>
      )}
    </details>
  );
}
