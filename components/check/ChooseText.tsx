import type { Ref } from "react";
import { countWords } from "@/lib/exam/words";
import { wordsText } from "./words-text";

/** Says that another device has changed the text too. Give it a place in an element with the role "alert". */
export function TextConflict({ ref, id = "choice", name = "message" }: { ref: Ref<HTMLHeadingElement>; id?: string; name?: string }) {
  return (
    <div className="warning">
      <h2 id={id} ref={ref} tabIndex={-1}>
        This {name} was also changed on another device
      </h2>
      <p className="mt-2">Both texts are safe. Choose which one to go on with: until then, nothing more is sent.</p>
    </div>
  );
}

/** The other device's text, and the choice between it and the one here. `labelledBy`: the `id` of its `TextConflict`, where a page can have several. */
export function ChooseText({ text, other, labelledBy = "choice", onChoose }: { text: string; other: string; labelledBy?: string; onChoose: (choice: "mine" | "other") => void }) {
  return (
    <section aria-labelledby={labelledBy} className="panel flex flex-col gap-4 p-5 sm:p-6">
      <h3 className="text-lg font-bold">The other text</h3>
      {other.trim() ? (
        <p lang="fr" className="note text-lg wrap-anywhere whitespace-pre-wrap">
          {other}
        </p>
      ) : (
        <p className="note">It is empty.</p>
      )}
      <p className="text-muted">
        {wordsText(countWords(other))}. The text on this screen has {wordsText(countWords(text))}.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => onChoose("mine")} className="btn btn-quiet max-sm:w-full">
          Keep the text on this screen
        </button>
        <button type="button" onClick={() => onChoose("other")} className="btn btn-quiet max-sm:w-full">
          Use the other text
        </button>
      </div>
    </section>
  );
}
