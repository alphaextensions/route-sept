"use client";

import { useRouter } from "next/navigation";
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { unbroken } from "@/components/French";
import type { Notice as Reason } from "@/components/test-runner/attempt-session";
import { Clock } from "@/components/test-runner/Clock";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { Notice } from "@/components/test-runner/Notice";
import { PlaceContext } from "@/components/test-runner/place";
import { WRITING_MAX_LENGTH, type Draft } from "@/lib/checks/types";
import { countWords } from "@/lib/exam/words";
import { createCheckApi } from "./api";
import { createDraft } from "./draft";
import { partPath } from "./parts";
import { wordsText } from "./words-text";

const MINUTES = 8;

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
  const router = useRouter();
  const [draft] = useState(() =>
    createDraft({ checkId, saved, storage: learnerStorage(userId), api: createCheckApi(userId) }),
  );
  // Null until the page has read this device: what is typed earlier would be lost.
  const state = useSyncExternalStore(draft.subscribe, draft.getState, () => null);
  const [asking, setAsking] = useState(false);
  const place = { ...useContext(PlaceContext), home: partPath("writing") };

  useEffect(() => {
    draft.start();
    // Another tab may change the text, and a page that is put away may never come back.
    const onHide = () => {
      if (document.visibilityState === "hidden") draft.leave();
    };
    addEventListener("storage", draft.refresh);
    addEventListener("pagehide", draft.leave);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      removeEventListener("storage", draft.refresh);
      removeEventListener("pagehide", draft.leave);
      document.removeEventListener("visibilitychange", onHide);
      draft.stop();
    };
  }, [draft]);

  const done = !!state?.done;
  useEffect(() => {
    if (!done) return;
    router.refresh();
    // Runs once the feedback has taken the place of this page: a screen reader starts at its top.
    return () => {
      scrollTo(0, 0);
      document.querySelector<HTMLElement>("h1[tabindex]")?.focus({ preventScroll: true });
    };
  }, [done, router]);

  const text = state?.text ?? saved.text;
  const busy = !!state?.submitting || done;
  const { notice = null, submitNotice = null, startedAt = null } = state ?? {};

  function finish() {
    if (draft.text().trim()) void draft.submit();
    else setAsking(true);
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
              <p className="text-muted">{MINUTES} minutes, from your first key</p>
            ) : (
              <Countdown deadline={startedAt + MINUTES * 60_000} />
            )}
          </div>
          <textarea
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
        <div role="status" className="empty:hidden">
          {notice && !submitNotice && <Notice notice={notice}>{messages[notice] ?? FAULT}</Notice>}
        </div>
        <div role="alert" className="empty:hidden">
          {submitNotice && <Notice notice={submitNotice}>{submitMessages[submitNotice] ?? FAULT}</Notice>}
        </div>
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
              void draft.submit();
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
        {up ? `${MINUTES} minutes are up. Take the time you need to finish.` : warning}
      </div>
      {!up && <Clock deadline={deadline} now={Date.now} onWarning={setWarning} onEnd={() => setUp(true)} />}
    </>
  );
}
