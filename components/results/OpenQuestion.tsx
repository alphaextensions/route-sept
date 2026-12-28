"use client";

/** A link to one question of the review, which also opens it. Without JavaScript it still goes there. */
export function OpenQuestion({ number }: { number: number }) {
  const id = `question-${number}`;
  return (
    <a
      href={`#${id}`}
      onClick={() => ((document.getElementById(id) as HTMLDetailsElement).open = true)}
      className="grid size-11 place-items-center rounded-xl border-2 border-control font-bold text-spruce hover:bg-soft"
    >
      <span>
        <span className="sr-only">Question </span>
        {number}
      </span>
    </a>
  );
}
