import { useEffect, useRef, useState } from "react";
import { OptionList } from "@/components/test-runner/OptionList";
import { shuffled } from "@/lib/course/answers";
import { languagesOf } from "@/lib/course/language";
import { CheckButtons, Feedback, useMark } from "./parts";

/** Four options, then what was right and why. `right` is the text of the right one. */
export function Options({
  id,
  options,
  why,
  seed,
  answered,
  open = true,
  onChecked,
  onNext,
}: {
  /** Of the element with the question. */
  id: string;
  /** The first one is right. */
  options: string[];
  why: string;
  seed: string;
  answered: boolean;
  /** The question has been asked. Before that the options can be read, and one chosen, but not checked. */
  open?: boolean;
  onChecked: (right: boolean) => void;
  onNext: () => void;
}) {
  const { mark, round, check, again } = useMark(onChecked);
  const [chosen, setChosen] = useState<number | null>(null);
  const shown = shuffled(options, seed);
  const right = shown.indexOf(options[0]);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // "Try again" is gone, and the focus with it.
    if (round) form.current!.querySelector("input")!.focus();
  }, [round]);
  return (
    <form
      ref={form}
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (open && chosen !== null && !mark) check(chosen === right ? "right" : "wrong");
      }}
    >
      <OptionList
        name={id}
        labelledBy={id}
        options={shown}
        languages={languagesOf(shown)}
        chosen={chosen}
        onChoose={setChosen}
        right={mark ? right : undefined}
      />
      {mark ? (
        <Feedback
          mark={mark}
          why={why}
          onAgain={() => {
            setChosen(null);
            again();
          }}
          onNext={onNext}
        />
      ) : (
        open && <CheckButtons ready={chosen !== null} missing="Choose an answer first." answered={answered} onNext={onNext} />
      )}
    </form>
  );
}
