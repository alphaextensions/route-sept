import { useId, type ReactNode, type Ref, type RefObject } from "react";
import { ChooseText, TextConflict } from "@/components/check/ChooseText";
import type { createDraft, DraftState } from "@/components/check/draft";
import { SaveNotice } from "./SaveNotice";

/** What stands in the way of saving a text: no connection, or another device's text to choose between. `children`: other things to say at once. */
export function TextTrouble({ draft, state, text, box, conflict, name = "text", children }: {
  draft: ReturnType<typeof createDraft>;
  state: DraftState | null;
  text: string;
  /** Gets the focus after the choice. */
  box: RefObject<HTMLElement | null>;
  conflict: Ref<HTMLHeadingElement>;
  /** Tells several texts on one page apart. */
  name?: string;
  children?: ReactNode;
}) {
  // The writing paper shows several of these at once.
  const id = useId();
  const { notice = null, other = null } = state ?? {};
  return (
    <>
      <div role="status" className="empty:sr-only">
        {notice && <SaveNotice notice={notice} work="Your text is" />}
      </div>
      <div role="alert" className="empty:sr-only">
        {other && <TextConflict ref={conflict} id={id} name={name} />}
        {children}
      </div>
      {other && (
        <ChooseText
          labelledBy={id}
          text={text}
          other={other.text}
          onChoose={(choice) => {
            draft.choose(choice);
            box.current?.focus();
          }}
        />
      )}
    </>
  );
}
