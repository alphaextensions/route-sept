"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { unbroken, withFrench } from "@/components/French";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { PlaceContext } from "@/components/test-runner/place";
import type { Card } from "@/lib/course/cards";
import { REVIEW_SESSION } from "@/lib/course/limits";
import { checkPhrase } from "@/lib/course/recall";
import { addDays, dueAfter, dueBy, nextBack, nextStage, phrases, whenDue, type DueDay } from "@/lib/course/review";
import { formatDay } from "@/lib/format-date";
import { emptyOutbox, isAnswered, reviewKey, type OutboxItem, type ReviewAnswer } from "./outbox";
import { PhraseList } from "./PhraseList";
import { HearPhrase } from "./SpeakButton";
import { focusFromTop } from "./show-box";
import { speaker } from "./speak-text";
import { createCourseOutbox, UnsentNotice } from "./UnsentWork";
import { useLearnerDay } from "./use-local-day";

export type Phrase = Pick<Card, "id" | "fr" | "en" | "due" | "stage"> & { /** Other forms that are as right. */ also?: string[] };
type DeckProps = {
  userId: string;
  /** Another one each time the server has made the page. */
  load: string;
  /** Those due by the last day that it can be for the learner now. The browser, which knows the day, takes the ones for it. */
  cards: Phrase[];
  dueDays: DueDay[];
  /** How many are enough for one day of this learner. */
  goal: number;
};

/** `load`: which of the server's pages this shows. The browser tests wait for the next one. */
function Shell({ load, children }: { load?: string; children: ReactNode }) {
  return (
    <main data-load={load} className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-5 py-10">
      {children}
    </main>
  );
}

/** The review of the phrases that are due. */
export function ReviewDeck({ days, serverDay, ...deck }: DeckProps & { days: string[]; serverDay: string }) {
  const today = useLearnerDay(days, serverDay);
  if (!today) {
    return (
      <Shell>
        <h1 className="text-4xl sm:text-5xl">Review</h1>
        <p className="text-muted">Getting your phrases…</p>
        <noscript>Reviewing needs JavaScript, which is switched off in this browser.</noscript>
      </Shell>
    );
  }
  return <Review {...deck} {...today} />;
}

type Result = { card: Phrase } & ReviewAnswer;
/** Other work that waits to be sent has nothing to do with the review. */
const isReview = ({ lesson }: OutboxItem) => lesson === null;

/**
 * One review, from its first phrase to its end. What it is about stays the same from the first letter typed or the first
 * answer, whatever is saved meanwhile. Before and after, it follows the server and the day.
 */
function Review({ userId, load, cards, dueDays, goal, day, now }: DeckProps & { day: string; now: () => string }) {
  const router = useRouter();
  const [storage] = useState(() => learnerStorage(userId));
  const take = () => {
    const due = cards.filter((card) => card.due <= day);
    // Answered already, though the server doesn't know yet.
    const open = due.filter((card) => !isAnswered(storage, card));
    const waiting = due.length - open.length;
    return { load, day, cards: open, waiting, total: dueBy(dueDays, day) - waiting, next: dueAfter(dueDays, day) };
  };
  const [review, setReview] = useState(take);
  const [results, setResults] = useState<Result[]>([]);
  const [position, setPosition] = useState(0);
  const [begun, setBegun] = useState(false);
  const empty = !review.cards.length;
  const underWay = begun && position < review.cards.length;
  // At the end of a review the cards at hand are old, so a new day alone is not enough there.
  if (!underWay && (review.load !== load || (!begun && review.day !== day))) {
    setReview(take());
    setBegun(false);
    setResults([]);
    setPosition(0);
  } else if (review.load !== load) {
    setReview({ ...review, load });
  }

  const [outbox] = useState(() => createCourseOutbox(userId));
  const { items } = useSyncExternalStore(outbox.subscribe, outbox.getState, () => emptyOutbox);
  const unsent = items.some(isReview);
  const answered = useRef(false);
  const onReturn = useEffectEvent(() => {
    if (document.visibilityState === "visible" && !underWay && (empty || now() !== review.day)) router.refresh();
  });
  /** The new day's phrases may not be here yet: the server made this page the day before. */
  const onNewDay = useEffectEvent(() => {
    // Where a review is under way or over, `onReturn` asks once the learner comes back to it.
    if (!begun) router.refresh();
  });
  const dayShown = useRef(day);
  useEffect(() => {
    // By the time that a return to the page is heard above, this page may have moved to the new day already.
    if (dayShown.current !== day) onNewDay();
    dayShown.current = day;
  }, [day]);
  const onOutbox = useEffectEvent((sent: boolean) => {
    // Phrases answered on an earlier page have reached the server: the next ones may be due.
    if (sent && empty) router.refresh();
  });
  useEffect(() => {
    let waiting = false;
    const unsubscribe = outbox.subscribe(() => {
      const unsent = outbox.getState().items.some(isReview);
      onOutbox(waiting && !unsent);
      waiting = unsent;
    });
    outbox.start();
    addEventListener("pagehide", speaker.stop);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      removeEventListener("pagehide", speaker.stop);
      document.removeEventListener("visibilitychange", onReturn);
      unsubscribe();
      speaker.stop();
      outbox.stop();
      // The next page may have been made before the last answer arrived.
      if (answered.current) router.refresh();
    };
  }, [outbox, router]);

  function answer(card: Phrase, remembered: boolean) {
    // The day may have changed since the review began.
    const given = { remembered, day: now(), due: card.due };
    setBegun(true);
    answered.current = true;
    setResults((all) => [...all, { card, ...given }]);
    storage.setItem(reviewKey(card.id), JSON.stringify(given));
    outbox.look();
  }

  const card = review.cards[position];
  return (
    <PlaceContext value={{ home: "/review", stillRunning: "", lastButton: "", done: "", ready: { text: "", link: "" }, after: () => "/review" }}>
      <Shell load={load}>
        <div className="grid gap-3">
          <h1 className={card ? "text-2xl" : "text-4xl sm:text-5xl"}>Review</h1>
          {card && (
            <>
              <p className="text-sm font-bold">
                Phrase {position + 1} of {review.cards.length}
              </p>
              <div className="flex gap-1" aria-hidden="true">
                {review.cards.map(({ id }, i) => (
                  <span key={id} className={`h-1.5 flex-1 rounded-full ${i === position ? "bg-text" : i < position ? "bg-spruce" : "bg-line"}`} />
                ))}
              </div>
            </>
          )}
        </div>
        <UnsentNotice outbox={outbox} items={items} />
        {card ? (
          <Question
            // Not by load: a phrase that is being answered stays as it is when the server makes the page again.
            key={card.id}
            card={card}
            first={position === 0}
            last={position === review.cards.length - 1}
            onBegin={() => setBegun(true)}
            onAnswer={(remembered) => answer(card, remembered)}
            onNext={() => {
              speaker.stop();
              scrollTo(0, 0);
              setPosition(position + 1);
            }}
          />
        ) : empty ? (
          <Nothing next={review.next} day={review.day} waiting={review.waiting} more={review.total} />
        ) : (
          <End results={results} goal={goal} more={review.total - review.cards.length} unsent={unsent} />
        )}
      </Shell>
    </PlaceContext>
  );
}

/**
 * There is no phrase to show. `waiting`: how many are answered already, though the server doesn't have the answers yet.
 * `more`: how many are due after those.
 */
function Nothing({ next, day, waiting, more }: { next: DueDay | null; day: string; waiting: number; more: number }) {
  let text = "Finish a lesson, and its phrases come here the day after. You see each one again after 1, 3, 7, 16 and 35 days.";
  if (next) text = `${nextBack(next, day)}, ${formatDay(next.due, "UTC")}.`;
  if (waiting) text = `You have answered ${phrases(waiting)}, and nothing else is due.`;
  if (more > 0) text = `You have answered ${phrases(waiting)}. ${phrases(more)} more can come once your answers are sent.`;
  return (
    <section className="panel grid justify-items-start gap-4 p-6 sm:p-8">
      <h2 className="text-2xl">{more > 0 ? "Your answers come first" : next || waiting ? "Nothing to review today" : "No phrases yet"}</h2>
      <p className="text-lg">{text}</p>
      <Link href="/today" prefetch={false} className="btn max-sm:w-full">
        See what to do today
      </Link>
    </section>
  );
}

/** Not answered yet; right but for its accents, which the learner corrects; or over, in one of four ways. */
type Mark = "open" | "almost" | "right" | "corrected" | "wrong" | "shown";

function Question({ card, first, last, onBegin, onAnswer, onNext }: {
  card: Phrase;
  first: boolean;
  last: boolean;
  onBegin: () => void;
  /** Called once. */
  onAnswer: (remembered: boolean) => void;
  onNext: () => void;
}) {
  const [mark, setMark] = useState<Mark>("open");
  /** What the learner's own words are compared with: the phrase, or another right form of it. */
  const [form, setForm] = useState(card.fr);
  const [typed, setTyped] = useState("");
  const [hint, setHint] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const checkButton = useRef<HTMLButtonElement>(null);
  const answered = mark !== "open" && mark !== "almost";
  useEffect(() => {
    // Not when the page opens, where nothing has moved yet.
    if (!first) box.current!.focus({ preventScroll: true });
  }, [first]);
  useEffect(() => {
    // The message has moved it down, perhaps out of sight.
    if (mark === "almost") checkButton.current!.scrollIntoView({ block: "nearest" });
  }, [mark]);

  function check() {
    if (answered) return;
    if (!typed.trim()) return setHint("Type what you remember first, or choose “Show me”.");
    setHint("");
    const { mark: given, form } = checkPhrase(typed, card.fr, card.also);
    if (given !== "wrong") setForm(form);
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
        <p className="text-muted">Write this in French</p>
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
              {unbroken(form)}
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
          onChange={({ target }) => {
            setTyped(target.value);
            onBegin();
          }}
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
        <Answer mark={mark} form={form} card={card} last={last} onNext={onNext} onAnswer={onAnswer} />
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button ref={checkButton} type="submit" className="btn max-sm:w-full sm:min-w-40">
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
function Answer({ mark, form, card, last, onNext, onAnswer }: {
  mark: "right" | "corrected" | "wrong" | "shown";
  form: string;
  card: Phrase;
  last: boolean;
  onNext: () => void;
  onAnswer: (remembered: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The way on first, as after a long phrase it would be out of sight. What was right matters more, so that comes last.
    next.current!.scrollIntoView({ block: "nearest" });
    focusFromTop(box.current!);
  }, []);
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
        <div className="grid gap-3">
          <div className="flex items-center justify-between gap-4">
            <p lang="fr" className="text-xl font-bold">
              {unbroken(card.fr)}
            </p>
            <HearPhrase fr={card.fr} />
          </div>
          {known && form !== card.fr && <p>Your form is right too. This is the one in the lesson.</p>}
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
        <button ref={next} type="button" onClick={() => goOn(false)} className="btn max-sm:w-full sm:min-w-40">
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

function End({ results, more, goal, unsent }: { results: Result[]; more: number; goal: number; unsent: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current!.focus(), []);
  const { day } = results.at(-1)!;
  const known = results.filter(({ remembered }) => remembered).length;
  const again = results.length - known;
  const back = new Map<string, Phrase[]>();
  for (const { card, remembered, day } of results) {
    const due = addDays(day, nextStage(card.stage, remembered).days);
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
        {more > 0 && (
          <p>
            {phrases(more)} more {more === 1 ? "is" : "are"} waiting. More today? {goal} a day are plenty, and what is left can wait until tomorrow.
          </p>
        )}
        <div className="flex flex-wrap gap-3 max-sm:w-full">
          <Link href="/today" prefetch={false} className="btn max-sm:w-full">
            Back to today
          </Link>
          {/* A full load, which asks for the next phrases. Only once these are saved, or they would come again. */}
          {more > 0 && !unsent && (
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
