"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { AttemptView } from "@/lib/attempts/types";
import { ApiError, attemptApi } from "./api";
import { ATTEMPT_KEY, forgetAttempt, type SessionState } from "./attempt-session";
import { learnerStorage } from "./learner-storage";
import { SignInAgain } from "./Notice";
import { createRetrier } from "./retrier";
import { RunningTest } from "./RunningTest";

type Phase =
  /** Asking the server about the attempt this device remembers. */
  | { name: "checking"; notice: SessionState["notice"] }
  | { name: "ready"; busy: boolean; notice: SessionState["notice"] }
  | { name: "running"; view: AttemptView; offset: number; justStarted: boolean };

const reasonOf = (error: unknown) => (error instanceof ApiError ? error.reason : "unreachable");
const running = (view: AttemptView, justStarted: boolean): Phase => ({
  name: "running",
  view,
  offset: Date.parse(view.serverNow) - Date.now(),
  justStarted,
});

/** The short listening test in exam mode, from the start button to the result page. */
export function TestRunner({ userId, questions, minutes }: { userId: string; questions: number; minutes: number }) {
  const router = useRouter();
  const [storage] = useState(() => learnerStorage(userId));
  const [tabStorage] = useState(() => learnerStorage(userId, () => sessionStorage));
  const [phase, setPhase] = useState<Phase>({ name: "checking", notice: null });

  useEffect(() => {
    const check = createRetrier(async () => {
      const id = storage.getItem(ATTEMPT_KEY);
      if (!id) {
        setPhase({ name: "ready", busy: false, notice: null });
        return true;
      }
      try {
        const attempt = await attemptApi.load(id);
        if (attempt.status === "running") {
          setPhase(running(attempt, false));
        } else {
          // It finished, but this device never heard back.
          forgetAttempt(storage, id);
          router.replace(`/results/${id}`);
        }
        return true;
      } catch (error) {
        const reason = reasonOf(error);
        // The start never reached the server: the next one uses the same id.
        if (reason === "missing") setPhase({ name: "ready", busy: false, notice: null });
        else setPhase({ name: "checking", notice: reason === "finished" ? "unreachable" : reason });
        return reason === "missing";
      }
    });
    check.start();
    check.run();
    return check.stop;
  }, [router, storage]);

  async function start() {
    setPhase({ name: "ready", busy: true, notice: null });
    // Stored before the call, so that trying again after a lost response starts nothing new.
    const remembered = storage.getItem(ATTEMPT_KEY);
    const id = remembered ?? crypto.randomUUID();
    if (!remembered) storage.setItem(ATTEMPT_KEY, id);
    try {
      setPhase(running(await attemptApi.start(id), true));
    } catch (error) {
      const reason = reasonOf(error);
      if (reason === "finished" || reason === "missing") {
        // The remembered attempt is over, or not this learner's: begin a new one.
        forgetAttempt(storage, id);
        if (remembered) return start();
      }
      setPhase({ name: "ready", busy: false, notice: reason === "signed-out" ? reason : "unreachable" });
    }
  }

  if (phase.name === "running") {
    const { view, offset, justStarted } = phase;
    return <RunningTest view={view} offset={offset} justStarted={justStarted} storage={storage} tabStorage={tabStorage} />;
  }
  if (phase.name === "checking" && phase.notice) {
    return (
      <main className="card-page">
        <h1>Listening test</h1>
        <p role="alert" className="note">
          {phase.notice === "unreachable"
            ? "We couldn’t reach your test. We’ll keep trying; any answers you gave are safe on this device."
            : "You are signed out. Any answers you gave are safe on this device."}
        </p>
        {phase.notice === "signed-out" && <SignInAgain />}
      </main>
    );
  }
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-5 py-10">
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
            <dd className="font-display text-3xl font-extrabold">{number}</dd>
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
          {phase.notice === "signed-out"
            ? "You are signed out. Sign in again to start the test."
            : "We couldn’t start the test. Check your connection, then press the button again."}
        </p>
      )}
      {phase.notice === "signed-out" ? (
        <SignInAgain />
      ) : (
        <button
          type="button"
          onClick={start}
          disabled={phase.name === "checking" || phase.busy}
          className="btn disabled:opacity-100 sm:self-start"
        >
          {phase.name === "ready" && phase.busy ? "Starting…" : "Start the test"}
        </button>
      )}
    </main>
  );
}
