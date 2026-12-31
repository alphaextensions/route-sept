import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { LostText, Outbox } from "./outbox";

/** "m02-l1" as the course page numbers it. */
export function lessonPlace(id: string): string {
  const [, module, lesson] = /^m(\d+)-(?:l(\d+)|check)$/.exec(id) ?? [];
  if (!module) return "An earlier lesson";
  return `Module ${Number(module)}, ${lesson ? `lesson ${lesson}` : "checkpoint"}`;
}
/** The texts as one file to keep. */
export const copyOf = (texts: LostText[]) => texts.map(({ lesson, text }) => `${lessonPlace(lesson)}\n\n${text}\n`).join("\n\n");

function download(texts: LostText[]) {
  const address = URL.createObjectURL(new Blob([copyOf(texts)], { type: "text/plain;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: address, download: "route-sept-texts.txt" }).click();
  // Not at once: some browsers read it a moment later.
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

/** The way out for work that the server will not take: the learner sees it, can keep a copy, and takes it off this device. */
export function LostWork({ outbox, onGone }: { outbox: Outbox; onGone: () => void }) {
  /** What was lost when the question was opened. Null when it isn't open. */
  const [texts, setTexts] = useState<LostText[] | null>(null);
  return (
    <>
      <button type="button" onClick={() => setTexts(outbox.lost())} className="link cursor-pointer text-left">
        See it, or remove it from this device
      </button>
      {texts && (
        <ConfirmDialog
          title="Remove this work from this device?"
          stay="Leave it here"
          goOn="Remove it for good"
          onStay={() => setTexts(null)}
          onGoOn={() => {
            setTexts(null);
            outbox.letGo();
            onGone();
          }}
        >
          <div className="mt-3 grid gap-3">
            {texts.length > 0 ? (
              <>
                <p>We can’t save it, so once it is removed it is gone. Keep a copy first if you want one.</p>
                <ul className="grid gap-3">
                  {texts.map(({ lesson, step, text }) => (
                    <li key={`${lesson} ${step}`} className="grid gap-1">
                      <span className="text-sm text-muted">{lessonPlace(lesson)}</span>
                      <span lang="fr" className="note max-h-40 overflow-y-auto wrap-anywhere whitespace-pre-wrap" tabIndex={0}>
                        {text}
                      </span>
                    </li>
                  ))}
                </ul>
                <div>
                  <button type="button" onClick={() => download(texts)} className="link cursor-pointer">
                    Download a copy
                  </button>
                </div>
              </>
            ) : (
              <p>It is answers you gave in a lesson, not a text of yours. Everything that was saved before stays in your account.</p>
            )}
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}

/** Says that it is done. The button that had the focus is gone. */
export function WorkRemoved() {
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => message.current!.focus(), []);
  return (
    <p ref={message} tabIndex={-1} className="note">
      Removed from this device.
    </p>
  );
}
