"use client";

import { useEffect, useRef } from "react";

export function LeaveDialog({ recording, onStay, onLeave }: { recording: boolean; onStay: () => void; onLeave: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="leave-title"
      // The Escape key closes it too.
      onClose={({ currentTarget }) => {
        if (!currentTarget.open) onStay();
      }}
      className="m-auto w-[calc(100%-2.5rem)] max-w-md rounded-2xl border border-line bg-background p-6 text-text backdrop:bg-black/50"
    >
      <h2 id="leave-title">Leave the test?</h2>
      <p className="mt-3">
        The clock keeps running while you are away. Your answers are kept, and you can come back until the time is up.
      </p>
      {recording && <p className="mt-3 font-bold">Leaving ends the recording, and it can’t be played again.</p>}
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" onClick={onStay} className="btn grow">
          Stay
        </button>
        <button type="button" onClick={onLeave} className="btn btn-quiet grow">
          Leave the test
        </button>
      </div>
    </dialog>
  );
}
