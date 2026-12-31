"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { unbroken } from "@/components/French";
import { ExtraTimeNote } from "@/components/ExtraTimeNote";
import type { Notice as Reason } from "@/components/test-runner/attempt-session";
import { Clock } from "@/components/test-runner/Clock";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { Notice } from "@/components/test-runner/Notice";
import { PlaceContext } from "@/components/test-runner/place";
import { WRITING_MINUTES, type Draft } from "@/lib/checks/types";
import { withExtra, type ExtraTime } from "@/lib/exam/extra-time";
import { createCheckApi } from "./api";
import { ChooseText, TextConflict } from "./ChooseText";
import { createDraft } from "./draft";
import { partPath } from "./parts";
import { TextBox } from "./TextBox";
import { useDraft } from "./use-draft";
import { useFeedbackOnce } from "./use-feedback";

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
  extra,
}: {
  userId: string;
  checkId: string;
  /** What the server has. */
  saved: Draft;
  prompt: string;
  minWords: number;
  maxWords: number;
  extra: ExtraTime;
}) {
  const [draft, state] = useDraft(() =>
    createDraft({ checkId, saved, storage: learnerStorage(userId), api: createCheckApi(userId) }),
  );
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  /** How often "Finish writing" found that a choice comes first: each time the question gets the focus. */
  const [held, setHeld] = useState(0);
  useEffect(() => {
    if (held) question.current?.focus();
  }, [held]);
  const place = { ...useContext(PlaceContext), home: partPath("writing") };

  const minutes = withExtra(WRITING_MINUTES, extra);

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
        <TextBox ref={box} text={text} onChange={draft.change} readOnly={!state || busy} minWords={minWords} maxWords={maxWords}>
          {startedAt === null ? (
            <p className="text-muted">{minutes} minutes, from your first key</p>
          ) : (
            <Countdown minutes={minutes} deadline={startedAt + minutes * 60_000} />
          )}
        </TextBox>
        {startedAt === null && <ExtraTimeNote extra={extra} />}
        <div role="status" className="empty:sr-only">
          {notice && !submitNotice && <Notice notice={notice}>{messages[notice] ?? FAULT}</Notice>}
        </div>
        <div role="alert" className="empty:sr-only">
          {other && <TextConflict ref={question} />}
          {submitNotice && !other && <Notice notice={submitNotice}>{submitMessages[submitNotice] ?? FAULT}</Notice>}
        </div>
        {other && <ChooseText text={text} other={other.text} onChoose={choose} />}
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
function Countdown({ minutes, deadline }: { minutes: number; deadline: number }) {
  const [up, setUp] = useState(() => Date.now() >= deadline);
  const [warning, setWarning] = useState("");
  return (
    <>
      <div role="status" className={up ? "text-muted" : "sr-only"}>
        {up ? `${minutes} minutes are up. Take the time you need to finish.` : warning}
      </div>
      {!up && <Clock deadline={deadline} now={Date.now} onWarning={setWarning} onEnd={() => setUp(true)} />}
    </>
  );
}
