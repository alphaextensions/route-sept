import type { ReactNode, Ref } from "react";
import { WRITING_MAX_LENGTH } from "@/lib/checks/types";
import { countWords } from "@/lib/exam/words";
import { wordsText } from "./words-text";

/** Where the learner writes, with a word count. `children`: what stands beside the label, such as a clock. */
export function TextBox({
  ref,
  text,
  onChange,
  readOnly,
  minWords,
  maxWords,
  id = "text",
  label = "Your text",
  children,
}: {
  ref: Ref<HTMLTextAreaElement>;
  text: string;
  onChange: (text: string) => void;
  readOnly: boolean;
  minWords: number;
  maxWords: number;
  /** Both tell several boxes on one page apart. */
  id?: string;
  label?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <label htmlFor={id} className="text-lg font-bold">
          {label}
        </label>
        {children}
      </div>
      <textarea
        ref={ref}
        id={id}
        lang="fr"
        rows={12}
        value={text}
        onChange={({ target }) => onChange(target.value)}
        readOnly={readOnly}
        maxLength={WRITING_MAX_LENGTH}
        aria-describedby={`${id}-length`}
        // The exam has no spelling help either.
        spellCheck={false}
        autoCorrect="off"
        autoComplete="off"
        className="field w-full resize-y py-3 text-lg leading-relaxed"
      />
      <p id={`${id}-length`} className="flex flex-wrap justify-between gap-x-4">
        <span data-testid="words" className="font-bold tabular-nums">
          {wordsText(countWords(text))}
        </span>{" "}
        <span className="text-muted">
          The task asks for {minWords} to {maxWords}.
        </span>
      </p>
    </div>
  );
}
