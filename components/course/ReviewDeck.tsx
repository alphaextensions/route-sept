"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { unbroken, withFrench } from "@/components/French";
import { ApiError, createRequest, type FailureReason } from "@/components/test-runner/api";
import type { Card } from "@/lib/course/cards";
import { REVIEW_SESSION } from "@/lib/course/limits";
import { checkPhrase } from "@/lib/course/recall";
import { addDays, dueAfter, dueBy, nextStage, whenDue, type DueDay } from "@/lib/course/review";
import { formatDay } from "@/lib/format-date";
import { PhraseList } from "./PhraseList";
import { createReviewSaver, type ReviewAnswer } from "./review-saver";
import { HearPhrase } from "./SpeakButton";
import { speaker } from "./speak-text";
import { useLocalDay } from "./use-local-day";

export type Phrase = Pick<Card, "id" | "fr" | "en" | "due" | "stage">;

const phrases = (count: number) => (count === 1 ? "1 phrase" : `${count} phrases`);

function Shell({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-5 py-10">{children}</main>;
}

/**
 * The review of the phrases that are due. `cards` holds those due by the last day that it can be for the learner now; the
 * browser, which knows the day, takes the ones for it.
 */
export function ReviewDeck({ userId, cards, dueDays, days, serverDay }: {
  userId: string;
  cards: Phrase[];
  dueDays: DueDay[];
  days: string[];
  serverDay: string;
}) {
  const day = useLocalDay(days, serverDay);
  if (day === null) {
    return (
      <Shell>
        <h1 className="text-4xl sm:text-5xl">Review</h1>
        <p className="text-muted">Getting your phrases…</p>
        <noscript>Reviewing needs JavaScript, which is switched off in this browser.</noscript>
      </Shell>
    );
  }
  return <Review userId={userId} due={cards.filter((card) => card.due <= day)} total={dueBy(dueDays, day)} next={dueAfter(dueDays, day)} day={day} />;
}

function Review({ userId, due, total, next, day }: { userId: string; due: Phrase[]; total: number; next: DueDay | null; day: string }) {
  // What this review is about stays the same while it lasts, whatever is saved meanwhile.
  const [session] = useState({ cards: due.slice(0, REVIEW_SESSION), total, day });
  if (session.cards.length) return <Session userId={userId} {...session} />;
  return (
    <Shell>
      <h1 className="text-4xl sm:text-5xl">Review</h1>
      <section className="panel grid justify-items-start gap-4 p-6 sm:p-8">
        {next ? (
          <>
            <h2 className="text-2xl">Nothing to review today</h2>
            <p className="text-lg">
              {next.count === 1 ? "The next phrase comes" : `The next ${phrases(next.count)} come`} back {whenDue(next.due, day)}, {formatDay(next.due, "UTC")}.
            </p>
          </>
        ) : (
          <>
            <h2 className="text-2xl">No phrases yet</h2>
            <p className="text-lg">Finish a lesson, and its phrases come here the day after. You see each one again after 1, 3, 7, 16 and 35 days.</p>
          </>
        )}
        <Link href="/today" prefetch={false} className="btn max-sm:w-full">
          See what to do today
        </Link>
      </section>
    </Shell>
  );
}

const notices: Partial<Record<FailureReason, string>> = {
  unreachable: "No connection right now. Keep this page open and your answers are sent when it returns. You can go on.",
  "signed-out": "You are signed out, so your answers can’t be saved. Sign in again: the phrases will still be here.",
  "other-account": "Another account is signed in now, so your answers can’t be saved. Load the page again to go on with that account.",
  rejected: "We couldn’t save your answers. Check that the date on this device is right, then load the page again.",
};
const FAULT = "Something went wrong on our side. Keep this page open while we try again. You can go on.";

type Result = { card: Phrase; remembered: boolean };

function Session({ userId, cards, total, day }: { userId: string; cards: Phrase[]; total: number; day: string }) {
  const [saver] = useState(() => {
    const request = createRequest(userId);
    return createReviewSaver(async ({ id, remembered, today }: ReviewAnswer) => {
      const { due } = (await request("PUT", `/api/review/${id}`, { remembered, today })).json;
      // A Wi-Fi login page can answer too.
      if (typeof due !== "string") throw new ApiError("unreachable");
      return due;
    });
  });
  const { unsaved, notice, dues } = useSyncExternalStore(saver.subscribe, saver.getState, saver.getState);
  const [results, setResults] = useState<Result[]>([]);
  const [position, setPosition] = useState(0);

  useEffect(() => {
    saver.start();
    addEventListener("pagehide", speaker.stop);
    return () => {
      removeEventListener("pagehide", speaker.stop);
      speaker.stop();
      saver.stop();
    };
  }, [saver]);

  function answer(card: Phrase, remembered: boolean) {
    setResults((all) => [...all, { card, remembered }]);
    saver.add({ id: card.id, remembered, today: day });
  }

  const card = cards[position];
  return (
    <Shell>
      <div className="grid gap-3">
        <h1 className={card ? "text-2xl" : "text-4xl sm:text-5xl"}>Review</h1>
        {card && (
          <>
            <p className="text-sm font-bold">
              Phrase {position + 1} of {cards.length}
            </p>
            <div className="flex gap-1" aria-hidden="true">
              {cards.map(({ id }, i) => (
                <span key={id} className={`h-1.5 flex-1 rounded-full ${i === position ? "bg-text" : i < position ? "bg-spruce" : "bg-line"}`} />
              ))}
            </div>
          </>
        )}
      </div>
      <div role="status" className="empty:hidden">
        {notice && unsaved > 0 && (
          <div className="note">
            <p>{notices[notice] ?? FAULT}</p>
            {notice === "signed-out" && (
              <Link href="/sign-in?next=%2Freview" className="link">
                Sign in again
              </Link>
            )}
          </div>
        )}
      </div>
      {card ? (
        <Question
          key={card.id}
          card={card}
          first={position === 0}
          last={position === cards.length - 1}
          onAnswer={(remembered) => answer(card, remembered)}
          onNext={() => {
            speaker.stop();
            scrollTo(0, 0);
            setPosition(position + 1);
          }}
        />
      ) : (
        <End results={results} dues={dues} day={day} more={total - cards.length} unsaved={unsaved} />
      )}
    </Shell>
  );
}

/** Not answered yet; right but for its accents, which the learner corrects; or over, in one of four ways. */
type Mark = "open" | "almost" | "right" | "corrected" | "wrong" | "shown";

function Question({ card, first, last, onAnswer, onNext }: {
  card: Phrase;
  first: boolean;
  last: boolean;
  /** Called once. */
  onAnswer: (remembered: boolean) => void;
  onNext: () => void;
}) {
  const [mark, setMark] = useState<Mark>("open");
  const [typed, setTyped] = useState("");
  const [hint, setHint] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const answered = mark !== "open" && mark !== "almost";
  useEffect(() => {
    // Not when the page opens, where nothing has moved yet.
    if (!first) box.current!.focus({ preventScroll: true });
  }, [first]);

  function check() {
    if (answered) return;
    if (!typed.trim()) return setHint("Type what you remember first, or choose “Show me”.");
    setHint("");
    const given = checkPhrase(typed, card.fr);
    if (mark === "almost") {
      if (given === "right") setMark("corrected");
      else setHint("Not the same yet. Compare it with the phrase above, letter by letter.");
      return;
    }
    if (given === "accents") {
      setMark("almost");
      onAnswer(true);
      box.current!.focus();
    } else if (given === "right") {
      setMark("right");
      onAnswer(true);
    } else {
      // Kept once the learner goes on: they may have said it another way.
      setMark("wrong");
    }
  }
  function show() {
    setHint("");
    setMark("shown");
    onAnswer(false);
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        check();
      }}
    >
      <div className="panel grid gap-1 p-5 sm:p-7">
        <p className="text-muted">Say this in French</p>
        <h2 id="phrase" className="text-2xl leading-snug sm:text-3xl">
          {withFrench(card.en)}
        </h2>
      </div>

      {/* Always there, so that a screen reader hears what is put in it. */}
      <div role="status" className="empty:sr-only">
        {mark === "almost" && (
          <div className="note grid gap-1">
            <p className="font-bold">Almost: only the accents are missing or different.</p>
            <p lang="fr" className="text-lg font-bold">
              {unbroken(card.fr)}
            </p>
            <p>Correct your answer below. It counts as known either way.</p>
          </div>
        )}
      </div>

      <div className="grid gap-2">
        <label htmlFor="recall" className="font-bold">
          In French
        </label>
        <textarea
          ref={box}
          id="recall"
          lang="fr"
          rows={2}
          value={typed}
          onChange={({ target }) => setTyped(target.value)}
          onKeyDown={(event) => {
            // One phrase: Enter checks it, as in a line of text.
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form!.requestSubmit();
          }}
          readOnly={answered}
          aria-describedby="phrase"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={300}
          className="field w-full py-3 text-lg read-only:border-line"
        />
      </div>

      {answered ? (
        <Answer mark={mark} card={card} last={last} onNext={onNext} onAnswer={onAnswer} />
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button type="submit" className="btn max-sm:w-full sm:min-w-40">
              Check
            </button>
            {mark === "almost" ? (
              <button type="button" onClick={onNext} className="link cursor-pointer">
                Go on without correcting
              </button>
            ) : (
              <button type="button" onClick={show} className="btn btn-quiet max-sm:w-full">
                Show me
              </button>
            )}
          </div>
          <p role="status" className="empty:sr-only">
            {hint}
          </p>
        </div>
      )}
    </form>
  );
}

const titles = { right: "Right", corrected: "Now it’s right", wrong: "Not the same phrase", shown: "Here it is" };

/** The phrase in French, what happens to it, and the way on. It takes the focus, which also reads it out. */
function Answer({ mark, card, last, onNext, onAnswer }: {
  mark: "right" | "corrected" | "wrong" | "shown";
  card: Phrase;
  last: boolean;
  onNext: () => void;
  onAnswer: (remembered: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current!.focus(), []);
  const known = mark === "right" || mark === "corrected";
  const { days } = nextStage(card.stage, known);
  /** A wrong answer is kept only now. */
  const goOn = (remembered: boolean) => {
    if (mark === "wrong") onAnswer(remembered);
    onNext();
  };
  return (
    <div className="grid gap-5">
      <div
        ref={box}
        tabIndex={-1}
        role="group"
        aria-labelledby="result"
        aria-describedby="answer"
        className={`grid scroll-my-6 gap-3 rounded-2xl border-2 bg-soft px-4 py-4 sm:px-5 ${known ? "border-spruce" : "border-control"}`}
      >
        <h3 id="result" className="flex items-center gap-2.5 font-display text-xl font-extrabold">
          <span aria-hidden="true" className={`grid size-7 place-items-center rounded-full border-2 ${known ? "border-spruce bg-spruce text-on-spruce" : "border-text"}`}>
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
              <path d={known ? "m5 12.5 5 5 9-11" : "M6 12h12"} />
            </svg>
          </span>
          {titles[mark]}
        </h3>
        <div id="answer" className="grid gap-3">
          <div className="flex items-center justify-between gap-4">
            <p lang="fr" className="text-xl font-bold">
              {unbroken(card.fr)}
            </p>
            <HearPhrase fr={card.fr} />
          </div>
          <p className="text-muted">
            {known
              ? `It comes back in ${days} days.`
              : mark === "wrong"
                ? "It comes back tomorrow. If your words mean the same and the French is right, count it as known."
                : "Read it once aloud. It comes back tomorrow."}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" onClick={() => goOn(false)} className="btn max-sm:w-full sm:min-w-40">
          {last ? "Finish the review" : "Next phrase"}
        </button>
        {mark === "wrong" && (
          <button type="button" onClick={() => goOn(true)} className="btn btn-quiet max-sm:w-full">
            Count it as known
          </button>
        )}
      </div>
    </div>
  );
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

function End({ results, dues, day, more, unsaved }: { results: Result[]; dues: Record<string, string>; day: string; more: number; unsaved: number }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current!.focus(), []);
  const known = results.filter(({ remembered }) => remembered).length;
  const again = results.length - known;
  const back = new Map<string, Phrase[]>();
  for (const { card, remembered } of results) {
    const due = dues[card.id] ?? addDays(day, nextStage(card.stage, remembered).days);
    back.set(due, [...(back.get(due) ?? []), card]);
  }
  const address = "/review";
  return (
    <>
      <section aria-labelledby="end" className="panel grid justify-items-start gap-4 p-6 sm:p-8">
        <h2 id="end" ref={heading} tabIndex={-1} className="text-3xl">
          Review done
        </h2>
        <p className="text-lg">
          {again === 0
            ? `You knew ${known === 1 ? "the phrase" : `all ${phrases(known)}`}.`
            : `You knew ${known} of ${results.length}. The ${again === 1 ? "other one comes" : `other ${again} come`} back tomorrow: seeing a phrase again is how it stays.`}
        </p>
        {more > 0 && <p>{phrases(more)} more {more === 1 ? "is" : "are"} waiting. They can wait until tomorrow too.</p>}
        <div className="flex flex-wrap gap-3 max-sm:w-full">
          <Link href="/today" prefetch={false} className="btn max-sm:w-full">
            Back to today
          </Link>
          {/* A full load, which asks for the next phrases. Only once these are saved, or they would come again. */}
          {more > 0 && unsaved === 0 && (
            <a href={address} className="btn btn-quiet max-sm:w-full">
              Review {Math.min(more, REVIEW_SESSION)} more
            </a>
          )}
        </div>
      </section>
      <section aria-labelledby="back" className="grid gap-5">
        <h2 id="back" className="text-2xl">
          When they come back
        </h2>
        {[...back].sort(([one], [other]) => (one < other ? -1 : 1)).map(([due, cards]) => (
          <div key={due} className="grid gap-3">
            <h3 className="font-bold">
              {capital(whenDue(due, day))} <span className="font-normal text-muted">({formatDay(due, "UTC")})</span>
            </h3>
            <PhraseList phrases={cards} />
          </div>
        ))}
      </section>
    </>
  );
}
