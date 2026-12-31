"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Asks before something that can't be undone. Staying is the first button, and what the Escape key does. */
export function ConfirmDialog({
  title,
  stay,
  goOn,
  onStay,
  onGoOn,
  children,
}: {
  title: string;
  stay: string;
  goOn: string;
  onStay: () => void;
  onGoOn: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // A layout effect ends while the dialog is still in the page: closing it there gives the focus back to the button that opened it.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      // The Escape key closes it too.
      onClose={({ currentTarget }) => {
        if (!currentTarget.open) onStay();
      }}
      className="m-auto w-[calc(100%-2.5rem)] max-w-md rounded-2xl border border-line bg-background p-6 text-text backdrop:bg-black/50"
    >
      <h2 id="dialog-title">{title}</h2>
      {children}
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" onClick={onStay} className="btn grow">
          {stay}
        </button>
        <button type="button" onClick={onGoOn} className="btn btn-quiet grow">
          {goOn}
        </button>
      </div>
    </dialog>
  );
}
