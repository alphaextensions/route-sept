import type { ReactNode } from "react";
import "./questions.css";

/** Questions with their answers, each closed until it is asked for. */
export function Questions({ items }: { items: [question: string, reply: ReactNode][] }) {
  return items.map(([question, reply]) => (
    <details key={question} className="question">
      <summary>
        {question}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14" className="question-open" />
          <path d="M5 12h14" />
        </svg>
      </summary>
      <p>{reply}</p>
    </details>
  ));
}
