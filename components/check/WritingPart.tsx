"use client";

import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { unbroken } from "@/components/French";
import type { Notice as Reason } from "@/components/test-runner/attempt-session";
import { Clock } from "@/components/test-runner/Clock";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { Notice } from "@/components/test-runner/Notice";
import { PlaceContext } from "@/components/test-runner/place";
import { WRITING_MAX_LENGTH, WRITING_MINUTES, type Draft } from "@/lib/checks/types";
import { countWords } from "@/lib/exam/words";
import { createCheckApi } from "./api";
import { createDraft } from "./draft";
import { partPath } from "./parts";
import { useFeedbackOnce } from "./use-feedback";
import { wordsText } from "./words-text";

const FAULT = "Something went wrong on our side. Your text is safe on this device.";
const messages: Partial<Record<Reason, string>> = {
  unreachable: "No connection right now. Your text is safe on this device and will be sent when it returns.",
  "signed-out": "You are signed out. Your text is safe on this device.",
  "other-account":
    "Another account is signed in now. Your text is safe on this device: sign in with the account you started with.",
  missing: "We can’t find this test any more. Your text is still on this device.",
};
const submitMessages: typeof messages = {
  ...messages,
  unreachable:
    "We couldn’t confirm that this part is finished, because there is no connection. Your text is safe on this device. Press the button again when the connection returns.",
  server: `${FAULT} Press the button again in a moment.`,
};

/** The writing part, until the text is submitted. Then the server shows the feedback in its place. */
export function WritingPart({
  userId,
  checkId,
  saved,
  prompt,
  minWords,
  maxWords,
}: {
  userId: string;
  checkId: string;
  /** What the server has. */
  saved: Draft;
  prompt: string;
  minWords: number;
  maxWords: number;
}) {
  const [draft] = useState(() =>
    createDraft({ checkId, saved, storage: learnerStorage(userId), api: createCheckApi(userId) }),
  );
  // Null until the page has read this device: what is typed earlier would be lost.
  const state = useSyncExternalStore(draft.subscribe, draft.getState, () => null);
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  /** How often "Finish writing" found that a choice comes first: each time the question gets the focus. */
  const [held, setHeld] = useState(0);
  useEffect(() => {
    if (held) question.current?.focus();
  }, [held]);
  const place = { ...useContext(PlaceContext), home: partPath("writing") };

  useEffect(() => {
    draft.start();
    // Another tab may change the text, and a page that is put away may never come back.
    const onVisibility = () => {
      if (document.visibilityState === "hidden") draft.leave();
      else draft.look();
    };
    // One that the browser kept may be days old.
    const onPageShow = ({ persisted }: PageTransitionEvent) => {
      if (persisted) draft.look();
    };
    addEventListener("storage", draft.refresh);
    addEventListener("pagehide", draft.leave);
    addEventListener("pageshow", onPageShow);
    addEventListener("online", draft.look);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      removeEventListener("storage", draft.refresh);
      removeEventListener("pagehide", draft.leave);
      removeEventListener("pageshow", onPageShow);
      removeEventListener("online", draft.look);
      document.removeEventListener("visibilitychange", onVisibility);
      draft.stop();
    };
  }, [draft]);

  const done = !!state?.done;
  useFeedbackOnce(done);

  const text = state?.text ?? saved.text;
  const busy = !!state?.submitting || done;
  const { notice = null, submitNotice = null, startedAt = null, other = null } = state ?? {};

  async function submit() {
    await draft.submit();
    if (draft.getState().other) setHeld((times) => times + 1);
  }
  function finish() {
    if (other || draft.text().trim()) void submit();
    else setAsking(true);
  }
  function choose(choice: "mine" | "other") {
    draft.choose(choice);
    box.current?.focus();
  }

  return (
    <PlaceContext value={place}>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-10">
        <div>
          <h1 className="text-4xl sm:text-5xl">Writing</h1>
          <p className="mt-3 text-lg">
            Write one message in French. It is saved as you type, so you can stop and carry on later.
          </p>
        </div>
        <section aria-labelledby="task" className="note">
          <h2 id="task">The task</h2>
          <p lang="fr" className="mt-2 text-lg">
            {unbroken(prompt)}
          </p>
        </section>
        <div className="flex flex-col gap-3">
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <label htmlFor="text" className="text-lg font-bold">
              Your text
            </label>
            {startedAt === null ? (
              <p className="text-muted">{WRITING_MINUTES} minutes, from your first key</p>
            ) : (
              <Countdown deadline={startedAt + WRITING_MINUTES * 60_000} />
            )}
          </div>
          <textarea
            ref={box}
            id="text"
            lang="fr"
            rows={12}
            value={text}
            onChange={({ target }) => draft.change(target.value)}
            readOnly={!state || busy}
            maxLength={WRITING_MAX_LENGTH}
            aria-describedby="length"
            // The exam has no spelling help either.
            spellCheck={false}
            autoCorrect="off"
            autoComplete="off"
            className="field w-full resize-y py-3 text-lg leading-relaxed"
          />
          <p id="length" className="flex flex-wrap justify-between gap-x-4">
            <span data-testid="words" className="font-bold tabular-nums">
              {wordsText(countWords(text))}
            </span>{" "}
            <span className="text-muted">
              The task asks for {minWords} to {maxWords}.
            </span>
          </p>
        </div>
        <div role="status" className="empty:sr-only">
          {notice && !submitNotice && <Notice notice={notice}>{messages[notice] ?? FAULT}</Notice>}
        </div>
        <div role="alert" className="empty:sr-only">
          {other && (
            <div className="warning">
              <h2 id="choice" ref={question} tabIndex={-1}>
                This message was also changed on another device
              </h2>
              <p className="mt-2">Both texts are safe. Choose which one to go on with: until then, nothing more is sent.</p>
            </div>
          )}
          {submitNotice && !other && <Notice notice={submitNotice}>{submitMessages[submitNotice] ?? FAULT}</Notice>}
        </div>
        {other && (
          <section aria-labelledby="choice" className="panel flex flex-col gap-4 p-5 sm:p-6">
            <h3 className="text-lg font-bold">The other text</h3>
            {other.text.trim() ? (
              <p lang="fr" className="note text-lg wrap-anywhere whitespace-pre-wrap">
                {other.text}
              </p>
            ) : (
              <p className="note">It is empty.</p>
            )}
            <p className="text-muted">
              {wordsText(countWords(other.text))}. The text on this screen has {wordsText(countWords(text))}.
            </p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => choose("mine")} className="btn btn-quiet max-sm:w-full">
                Keep the text on this screen
              </button>
              <button type="button" onClick={() => choose("other")} className="btn btn-quiet max-sm:w-full">
                Use the other text
              </button>
            </div>
          </section>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <button type="button" onClick={finish} disabled={busy} className="btn disabled:opacity-100 max-sm:w-full">
            {busy ? "Finishing…" : "Finish writing"}
          </button>
          {done ? (
            // A plain link, for when the feedback doesn't appear by itself.
            <a href={partPath("writing")} className="link">
              See your tips
            </a>
          ) : (
            <p className="text-muted">After that, your text can’t be changed.</p>
          )}
        </div>
        {asking && (
          <ConfirmDialog
            title="Finish without a text?"
            stay="Go on writing"
            goOn="Finish all the same"
            onStay={() => setAsking(false)}
            onGoOn={() => {
              setAsking(false);
              void submit();
            }}
          >
            <p className="mt-3">You haven’t written anything yet, and you can’t come back to this part afterwards.</p>
          </ConfirmDialog>
        )}
      </main>
    </PlaceContext>
  );
}

/** Shows the pace of the exam. At zero it only says so. */
function Countdown({ deadline }: { deadline: number }) {
  const [up, setUp] = useState(() => Date.now() >= deadline);
  const [warning, setWarning] = useState("");
  return (
    <>
      <div role="status" className={up ? "text-muted" : "sr-only"}>
        {up ? `${WRITING_MINUTES} minutes are up. Take the time you need to finish.` : warning}
      </div>
      {!up && <Clock deadline={deadline} now={Date.now} onWarning={setWarning} onEnd={() => setUp(true)} />}
    </>
  );
}
