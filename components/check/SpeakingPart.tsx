"use client";

import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ExtraTimeNote } from "@/components/ExtraTimeNote";
import { ApiError } from "@/components/test-runner/api";
import type { Notice as Reason } from "@/components/test-runner/attempt-session";
import { Notice } from "@/components/test-runner/Notice";
import { PlaceContext } from "@/components/test-runner/place";
import { SPEAKING_SECONDS, type SpeakingInput } from "@/lib/checks/types";
import { withExtra, type ExtraTime } from "@/lib/exam/extra-time";
import type { Speech } from "@/lib/exam/speech";
import { createCheckApi } from "./api";
import { partPath } from "./parts";
import { SpeakingQuestion } from "./SpeakingQuestion";
import { useFeedbackOnce } from "./use-feedback";

const PREPARE_SECONDS = 30;

const FAULT = "Something went wrong on our side. Keep this page open, and press the button again in a moment.";
const messages: Partial<Record<Reason, string>> = {
  unreachable:
    "We couldn’t confirm that this part is finished, because there is no connection. Keep this page open, and press the button again when the connection returns.",
  "signed-out":
    "You are signed out, so this part isn’t saved yet. To keep your answers, sign in again in another tab, then press the button here once more. If you sign in here, speaking starts again.",
  "other-account":
    "Another account is signed in now, so this part isn’t saved. To keep your answers, sign in with the account you started with in another tab, then press the button here once more.",
  missing: "We can’t find this test any more, so this part can’t be saved.",
};

type Question = { text: string; audio: string };
const noAnswers: { i3: Speech | null; t1: Speech | null } = { i3: null, t1: null };
const never = () => () => {};

/** The speaking part, until it is finished or skipped. Then the server shows the feedback in its place. */
export function SpeakingPart({
  userId,
  checkId,
  questions,
  extra,
}: {
  userId: string;
  checkId: string;
  questions: { i3: Question; t1: Question };
  extra: ExtraTime;
}) {
  const speakFor = { i3: withExtra(SPEAKING_SECONDS.i3, extra), t1: withExtra(SPEAKING_SECONDS.t1, extra) };
  const prepareFor = withExtra(PREPARE_SECONDS, extra);
  const [api] = useState(() => createCheckApi(userId));
  // A press before the page has come to life would do nothing.
  const ready = useSyncExternalStore(never, () => true, () => false);
  const [step, setStep] = useState<"intro" | "i3" | "t1">("intro");
  /** Goes up to begin a question anew, which switches the microphone off and forgets the recording. */
  const [round, setRound] = useState(0);
  const [answers, setAnswers] = useState(noAnswers);
  /** False once the browser has refused it. */
  const [microphone, setMicrophone] = useState(true);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState<"finish" | "skip" | null>(null);
  const [notice, setNotice] = useState<Reason | null>(null);
  const [done, setDone] = useState(false);
  useFeedbackOnce(done);
  const place = { ...useContext(PlaceContext), home: partPath("speaking") };

  useEffect(() => {
    // The browser may keep the page and bring it back. Nothing recorded may be kept with it, so it starts again.
    const onLeave = () =>
      flushSync(() => {
        setStep("intro");
        setAnswers(noAnswers);
        setAsking(false);
      });
    addEventListener("pagehide", onLeave);
    return () => removeEventListener("pagehide", onLeave);
  }, []);

  const busy = !!sending || done;

  async function send(input: SpeakingInput) {
    setSending(input.skipped ? "skip" : "finish");
    setNotice(null);
    try {
      await api.finishSpeaking(checkId, input);
      setDone(true);
    } catch (error) {
      const reason = error instanceof ApiError ? error.reason : "unreachable";
      // Another tab or device has finished it.
      if (reason === "finished") setDone(true);
      else setNotice(reason);
    }
    setSending(null);
  }
  function goOn(speech: Speech | null) {
    const all = { ...answers, [step]: speech };
    setAnswers(all);
    if (step === "t1") return void send({ skipped: false, ...all });
    setNotice(null);
    setStep("t1");
  }

  const question = step !== "intro" && (
    <SpeakingQuestion
      key={`${step} ${round}`}
      title={`Question ${step === "i3" ? 1 : 2} of 2`}
      question={questions[step]}
      maxSeconds={speakFor[step]}
      prepareSeconds={step === "t1" ? prepareFor : 0}
      microphone={microphone}
      onMicrophone={setMicrophone}
      busy={busy}
      next={step === "i3" ? "Go on to question 2" : busy && sending !== "skip" ? "Finishing…" : "Finish speaking"}
      onNext={goOn}
    />
  );

  return (
    <PlaceContext value={place}>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-10">
        {question || (
          <>
            <div>
              <h1 className="text-4xl sm:text-5xl">Speaking</h1>
              <p className="mt-3 text-lg">Two questions, about 3 minutes. You answer aloud, in French.</p>
            </div>
            <p className="note text-lg">
              Your recording stays on this device and is gone when you close the page. We save only how long you spoke and
              how many long pauses you made.
            </p>
            <ul className="grid list-disc gap-2 pl-5 text-lg">
              <li>Question 1 is about you. You speak for up to {speakFor.i3} seconds.</li>
              <li>
                Question 2 asks for your opinion. You have {prepareFor} seconds to prepare, then up to{" "}
                {speakFor.t1} seconds to speak.
              </li>
              <li>You can play back your answer and record it again.</li>
              <li>
                Your browser asks for the microphone when you press “Record”. Without one, you can still answer aloud.
              </li>
              <li>If you use a screen reader, headphones keep its voice out of your recording.</li>
              <li>If you leave or reload this page, speaking starts again from question 1.</li>
            </ul>
            <ExtraTimeNote extra={extra} />
            <div>
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setStep("i3");
                }}
                disabled={!ready || busy}
                className="btn max-sm:w-full"
              >
                Start speaking
              </button>
            </div>
          </>
        )}
        <div role="alert" className="empty:sr-only">
          {notice && <Notice notice={notice}>{messages[notice] ?? FAULT}</Notice>}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 border-t-2 border-line pt-4">
          {done ? (
            // A plain link, for when the feedback doesn't appear by itself.
            <a href={partPath("speaking")} className="link">
              See your tips
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setAsking(true)}
              disabled={!ready || busy}
              className="link cursor-pointer disabled:cursor-default"
            >
              {sending === "skip" ? "Skipping…" : "Skip speaking"}
            </button>
          )}
        </div>
        {asking && (
          <ConfirmDialog
            title="Skip speaking?"
            stay="Stay"
            goOn="Skip this part"
            onStay={() => setAsking(false)}
            onGoOn={() => {
              setAsking(false);
              setRound(round + 1);
              void send({ skipped: true });
            }}
          >
            <p className="mt-3">You get no feedback on your speaking, and you can’t come back to this part afterwards.</p>
          </ConfirmDialog>
        )}
      </main>
    </PlaceContext>
  );
}
