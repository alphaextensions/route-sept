"use client";

import Link from "next/link";
import { useContext, useEffect, useRef } from "react";
import type { SessionState } from "./attempt-session";
import { Notice } from "./Notice";
import { PlaceContext } from "./place";

/** Shown from the end of the test until the server has given the result. */
export function FinishScreen({ state, result, onRetry }: { state: SessionState; result: string; onRetry: () => void }) {
  const { done, ready, visitor } = useContext(PlaceContext);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current!.focus(), []);

  return (
    <div className="flex flex-1 flex-col justify-center gap-4">
      <h1 ref={title} tabIndex={-1}>
        {state.finishing === "time" ? "Time is up" : "That was the last question"}
      </h1>
      {state.finishing === "time" && <p>Unanswered questions count as wrong, as in the exam.</p>}
      {state.finished && !visitor ? (
        // A plain link, for when the move there by itself stalls.
        <p>
          {ready.text}{" "}
          <a href={result} className="link">
            {ready.link}
          </a>
        </p>
      ) : state.notice === "unreachable" ? (
        <Notice notice="unreachable">
          {visitor
            ? "Your answers are only on this page. The test will finish when the connection returns. Keep this page open."
            : "Your answers are safe on this device. The test will finish when the connection returns. Keep this page open, or come back to it within a day."}
        </Notice>
      ) : state.notice ? (
        <Notice notice={state.notice} />
      ) : (
        <p>{done}</p>
      )}
      {state.notice && (
        <div className="flex flex-wrap gap-3">
          {state.notice !== "missing" && (
            <button type="button" onClick={onRetry} className="btn">
              Try again now
            </button>
          )}
          <Link href="/" className="btn btn-quiet">
            Go to the home page
          </Link>
        </div>
      )}
    </div>
  );
}
