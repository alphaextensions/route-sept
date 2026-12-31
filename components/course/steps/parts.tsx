import { useEffect, useRef, useState, type ReactNode } from "react";
import { LessonText } from "../LessonText";
import type { Mark } from "@/lib/course/answers";

/** What every step gets. */
export type StepProps<S> = {
  step: S;
  onNext: () => void;
};
export type MarkedProps<S> = StepProps<S> & {
  /** Items are shuffled by it: the same for the page as the server made it and for a reload. */
  seed: string;
  /** The learner has answered this step before, in this run. */
  answered: boolean;
  onAnswer: (right: boolean) => void;
};
/** For steps that are typed. The first time that only the accents are wrong, the learner may correct them. */
export type TypedProps<S> = MarkedProps<S> & {
  /** That one time is used up, in this run. */
  slipped: boolean;
  onSlip: () => void;
};

/** The step's title or question. It gets the focus when the step opens. */
export function StepTitle({ kind, id, children }: { kind: string; id?: string; children: ReactNode }) {
  return (
    <div>
      <p className="font-bold text-muted">{kind}</p>
      <h2 id={id} tabIndex={-1} className="mt-1 text-[1.375rem] sm:text-2xl">
        {children}
      </h2>
    </div>
  );
}

/** Holds the button that leads on. In a lesson on a phone it stays in sight above the bar, however long the step is: see globals.css. */
export const MainAction = ({ children }: { children: ReactNode }) => <div className="step-main max-sm:w-full">{children}</div>;

export const Continue = ({ onNext, children = "Continue" }: { onNext: () => void; children?: ReactNode }) => (
  <MainAction>
    <button type="button" onClick={onNext} className="btn max-sm:w-full sm:min-w-40">
      {children}
    </button>
  </MainAction>
);

/** The state of a marked step: null until it is checked. */
export function useMark(onAnswer: (right: boolean) => void, typed?: Pick<TypedProps<unknown>, "answered" | "slipped" | "onSlip">) {
  const [mark, setMark] = useState<Mark | null>(null);
  /** Goes up with each new try. */
  const [round, setRound] = useState(0);
  /** The learner is asked to correct the accents. Still so after a reload. */
  const [almost, setAlmost] = useState(!!typed?.slipped && !typed.answered);
  return {
    mark,
    round,
    almost,
    /** "accents" is almost right the first time, and wrong after that. */
    check(mark: Mark) {
      const slip = mark === "accents" && !!typed && !typed.slipped;
      setAlmost(slip);
      if (slip) return typed.onSlip();
      setMark(mark);
      onAnswer(mark === "right");
    },
    again() {
      setMark(null);
      setRound(round + 1);
    },
  };
}

/** Asks for the accents, without showing them. Always there, so that a screen reader doesn't miss the message. */
export function Almost({ show, counts }: { show: boolean; counts: boolean }) {
  return (
    <div id="almost" role="status" className="empty:sr-only">
      {show && (
        <p className="note">
          <strong>Almost.</strong> Only the accents or special letters are not right yet. Correct them, then check again.
          {counts && " It still counts as your first try."}
        </p>
      )}
    </div>
  );
}

/** The buttons under a question that isn't checked yet. `ready`: there is an answer to check. */
export function CheckButtons({
  ready,
  missing,
  answered,
  onShow,
  onNext,
}: {
  ready: boolean;
  /** What to do first, said when there is nothing to check. */
  missing: string;
  answered: boolean;
  /** Gives the answer away. */
  onShow?: () => void;
  onNext: () => void;
}) {
  const [asked, setAsked] = useState(false);
  return (
    <div className="step-row grid gap-3">
      <div className="step-row flex flex-wrap items-center gap-x-5 gap-y-2">
        <MainAction>
          <button
            type="submit"
            aria-disabled={!ready}
            onClick={(event) => {
              setAsked(!ready);
              if (!ready) event.preventDefault();
            }}
            className="btn max-sm:w-full sm:min-w-40"
          >
            Check
          </button>
        </MainAction>
        {onShow && (
          <button type="button" onClick={onShow} className="link cursor-pointer">
            Show me the answer
          </button>
        )}
        {answered && (
          <button type="button" onClick={onNext} className="link cursor-pointer">
            Go on without answering
          </button>
        )}
      </div>
      <p role="status" className="empty:sr-only">
        {asked && !ready && missing}
      </p>
      {answered && <p className="text-sm text-muted">You have answered this one before. Your first try is the one that counts.</p>}
    </div>
  );
}

const titles: Record<Mark, string> = { right: "Right", accents: "Not yet", wrong: "Not yet" };

/** What the learner hears back. It takes the focus, which also reads it out. */
export function Feedback({
  mark,
  answer,
  why,
  children,
  onAgain,
  onNext,
}: {
  mark: Mark;
  /** The right answer, when it doesn't show above. */
  answer?: ReactNode;
  why?: string;
  children?: ReactNode;
  onAgain: () => void;
  onNext: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current!.focus(), []);
  const right = mark === "right";
  return (
    <div className="flex flex-col gap-5">
      <div
        ref={box}
        tabIndex={-1}
        role="group"
        aria-labelledby="result"
        aria-describedby="explanation"
        className={`grid scroll-my-6 gap-3 rounded-2xl border-2 bg-soft px-4 py-4 sm:px-5 ${right ? "border-spruce" : "border-control"}`}
      >
        <h3 id="result" className="flex items-center gap-2.5 font-display text-xl font-extrabold">
          <span aria-hidden="true" className={`grid size-7 place-items-center rounded-full border-2 ${right ? "border-spruce bg-spruce text-on-spruce" : "border-text"}`}>
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
              <path d={right ? "m5 12.5 5 5 9-11" : "M6 12h12"} />
            </svg>
          </span>
          {titles[mark]}
        </h3>
        <div id="explanation" className="grid gap-3 empty:hidden">
          {answer}
          {children}
          {why && (
            <p>
              <LessonText>{why}</LessonText>
            </p>
          )}
        </div>
      </div>
      <div className="step-row flex flex-wrap items-center gap-x-5 gap-y-2">
        <Continue onNext={onNext} />
        {!right && (
          <button type="button" onClick={onAgain} className="btn btn-quiet max-sm:w-full">
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

/** The right answer in French, inside the feedback. */
export const RightAnswer = ({ children, en }: { children: ReactNode; en?: string }) => (
  <p>
    <span className="block text-sm text-muted">The right answer</span>
    <span lang="fr" className="block text-lg font-bold">
      {children}
    </span>
    {en && <span className="block">{en}</span>}
  </p>
);
