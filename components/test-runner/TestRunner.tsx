"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CardPage } from "@/components/CardPage";
import type { AttemptView } from "@/lib/attempts/types";
import { ApiError, createAttemptApi } from "./api";
import { ATTEMPT_KEY, forgetAttempt, hasWork, holdsAttempt, type Notice as Reason } from "./attempt-session";
import { learnerStorage, type KeyValue } from "./learner-storage";
import { Notice, noticeText, SignInAgain } from "./Notice";
import { createRetrier } from "./retrier";
import { RunningTest } from "./RunningTest";
import type { ServerTime } from "./server-clock";

type Phase =
  /** Asking the server about the attempt this device remembers. */
  | { name: "checking"; notice: Reason | null }
  | { name: "ready"; busy: boolean; notice: Reason | null }
  | { name: "running"; view: AttemptView; time: ServerTime; justStarted: boolean };

const reasonOf = (error: unknown) => (error instanceof ApiError ? error.reason : "unreachable");
const checkMessages: Partial<Record<Reason, string>> = {
  unreachable: "We couldn’t reach your test. We’ll keep trying; any answers you gave are safe on this device.",
};
const startMessages: Partial<Record<Reason, string>> = {
  "too-many": noticeText("too-many"),
  unreachable: "We couldn’t start the test. Check your connection, then press the button again.",
  "signed-out": "You are signed out. Sign in again to start the test.",
};

/**
 * Someone else has signed in since this page was made, so nothing may be stored or sent under its learner.
 * What that learner did here is never removed, only pointed out. With nothing to lose, the page is loaded
 * again, and the server says who is signed in.
 */
function onOtherAccount(storage: KeyValue, id: string, setPhase: (phase: Phase) => void) {
  if (hasWork(storage, id)) return setPhase({ name: "checking", notice: "other-account" });
  location.reload();
}

/** The short listening test in exam mode, from the start button to the result page. */
export function TestRunner({
  userId,
  wanted,
  questions,
  minutes,
}: {
  userId: string;
  /** The test to open if this device holds it, instead of the one it remembers. */
  wanted: string | null;
  questions: number;
  minutes: number;
}) {
  const router = useRouter();
  const [api] = useState(() => createAttemptApi(userId));
  const [storage] = useState(() => learnerStorage(userId));
  const [tabStorage] = useState(() => learnerStorage(userId, () => sessionStorage));
  const [phase, setPhase] = useState<Phase>({ name: "checking", notice: null });

  useEffect(() => {
    const check = createRetrier(async () => {
      const id = wanted && holdsAttempt(storage, wanted) ? wanted : storage.getItem(ATTEMPT_KEY);
      if (!id) {
        setPhase({ name: "ready", busy: false, notice: null });
        return true;
      }
      try {
        const { attempt, time } = await api.load(id);
        setPhase({ name: "running", view: attempt, time, justStarted: false });
        return true;
      } catch (error) {
        const reason = reasonOf(error);
        if (reason === "finished") {
          // This device never heard back.
          forgetAttempt(storage, id);
          router.replace(`/results/${id}`);
        } else if (reason === "other-account") {
          onOtherAccount(storage, id, setPhase);
        } else if (reason === "missing") {
          // The start never reached the server: the next one uses the same id. If there is work all the
          // same, the server lost the attempt: that work stays, and the next start is a new one.
          if (hasWork(storage, id) && storage.getItem(ATTEMPT_KEY) === id) storage.removeItem(ATTEMPT_KEY);
          setPhase({ name: "ready", busy: false, notice: null });
        } else {
          setPhase({ name: "checking", notice: reason });
          return reason === "rejected";
        }
        return true;
      }
    });
    check.start();
    check.run();
    return check.stop;
  }, [api, router, storage, wanted]);

  async function start() {
    setPhase({ name: "ready", busy: true, notice: null });
    // Stored before the call, so that trying again after a lost response starts nothing new.
    const remembered = storage.getItem(ATTEMPT_KEY);
    const id = remembered ?? crypto.randomUUID();
    if (!remembered) storage.setItem(ATTEMPT_KEY, id);
    try {
      const { attempt, time } = await api.start(id);
      setPhase({ name: "running", view: attempt, time, justStarted: true });
    } catch (error) {
      const reason = reasonOf(error);
      if (reason === "other-account") return onOtherAccount(storage, id, setPhase);
      if (reason === "finished" || reason === "missing") {
        // The remembered attempt is over, or its id isn't this learner's: begin a new one.
        if (reason === "finished") forgetAttempt(storage, id);
        else storage.removeItem(ATTEMPT_KEY);
        if (remembered) return start();
        return setPhase({ name: "ready", busy: false, notice: "server" });
      }
      setPhase({ name: "ready", busy: false, notice: reason });
    }
  }

  if (phase.name === "running") {
    const { view, time, justStarted } = phase;
    return (
      <RunningTest view={view} time={time} justStarted={justStarted} api={api} storage={storage} tabStorage={tabStorage} />
    );
  }
  if (phase.name === "checking" && phase.notice) {
    return (
      <CardPage>
        <h1>Listening test</h1>
        <div role="alert">
          <Notice notice={phase.notice}>{checkMessages[phase.notice]}</Notice>
        </div>
      </CardPage>
    );
  }
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-5 py-10">
      <div className="panel flex flex-col gap-6 p-6 sm:p-10">
        <h1 className="text-4xl sm:text-5xl">Listening test</h1>
        <p className="text-lg">
          Recordings from easy to hard, with a Canadian and a French voice. It is a short test in the style of TCF Canada, at
          the pace of the real exam.
        </p>
        <dl className="grid grid-cols-2 gap-3">
          {[
            [String(questions), "questions"],
            [`About ${minutes}`, "minutes"],
          ].map(([number, unit]) => (
            <div key={unit} className="flex flex-col-reverse rounded-2xl bg-soft px-4 py-3">
              <dt className="text-muted">{unit}</dt>
              <dd className="font-display text-2xl font-extrabold sm:text-3xl">{number}</dd>
            </div>
          ))}
        </dl>
        <ul className="grid list-disc gap-2 pl-5 marker:text-listening">
          <li>Each recording plays once. Then the question appears.</li>
          <li>Use headphones if you can, and find a quiet place.</li>
          <li>The clock starts when you press the button, and doesn’t stop if you leave.</li>
          <li>Your result is an estimate, not an official score.</li>
        </ul>
        {phase.notice && (
          <p role="alert" className="note">
            {startMessages[phase.notice] ?? "Something went wrong on our side. Please press the button again in a moment."}
          </p>
        )}
        {phase.name === "checking" ? (
          <p role="status" className="note">
            Checking for a running test…
          </p>
        ) : phase.notice === "signed-out" ? (
          <SignInAgain />
        ) : (
          <button type="button" onClick={start} disabled={phase.busy} className="btn disabled:opacity-100">
            {phase.busy ? "Starting…" : "Start the test"}
          </button>
        )}
      </div>
    </main>
  );
}
