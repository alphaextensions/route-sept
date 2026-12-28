"use client";

import { useEffect, useRef } from "react";
import type { SessionState } from "./attempt-session";
import { Notice } from "./Notice";

/** Shown from the end of the test until the server has given the result. */
export function FinishScreen({ state }: { state: SessionState }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current!.focus(), []);

  return (
    <div className="flex flex-1 flex-col justify-center gap-4">
      <h1 ref={title} tabIndex={-1}>
        {state.finishing === "time" ? "Time is up" : "That was the last question"}
      </h1>
      {state.finishing === "time" && <p>Unanswered questions count as wrong, as in the exam.</p>}
      {state.notice === "unreachable" ? (
        <Notice notice="unreachable">
          Your answers are safe on this device. The test will finish when the connection returns. Keep this page open, or
          come back to it within a day.
        </Notice>
      ) : state.notice ? (
        <Notice notice={state.notice} />
      ) : (
        <p>Working out your result…</p>
      )}
    </div>
  );
}
