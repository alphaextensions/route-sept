"use client";

import type { ReactNode } from "react";

const square = "grid size-11 place-items-center rounded-xl border-2 border-control font-bold text-spruce hover:bg-soft";

/** A link to one question of the review, which also opens it. Without JavaScript it still goes there. */
export function OpenQuestion({ number, className = square, children }: { number: number; className?: string; children?: ReactNode }) {
  const id = `question-${number}`;
  return (
    <a href={`#${id}`} onClick={() => ((document.getElementById(id) as HTMLDetailsElement).open = true)} className={className}>
      {children ?? (
        <span>
          <span className="sr-only">Question </span>
          {number}
        </span>
      )}
    </a>
  );
}
