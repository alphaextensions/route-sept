"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import type { ExtraTime } from "@/lib/exam/extra-time";
import { ATTEMPT_KEY, forgetAttempt, hasWork, holdsAttempt } from "./attempt-session";
import { EntryScreen, useEntry } from "./entry";
import type { KeyValue } from "./learner-storage";

export const listeningIntro =
  "Recordings from easy to hard. It is a short test in the style of TCF Canada, at the pace of the real exam.";
export const listeningRules = [
  "Each recording plays once. Then the question appears.",
  "Use headphones if you can, and find a quiet place.",
  "The clock starts when you press the button, and doesn’t stop if you leave.",
  "Your result is an estimate, not an official score.",
];

/** The short listening test in exam mode, from the start button to the result page. */
export function TestRunner({
  userId,
  wanted,
  questions,
  minutes,
  extra,
}: {
  userId: string;
  /** The test to open if this device holds it, instead of the one it remembers. */
  wanted: string | null;
  questions: number;
  minutes: number;
  extra: ExtraTime;
}) {
  const router = useRouter();
  const entry = useEntry(userId, {
    find: useCallback(
      (storage: KeyValue) => (wanted && holdsAttempt(storage, wanted) ? wanted : storage.getItem(ATTEMPT_KEY)),
      [wanted],
    ),
    onFinished(id, storage) {
      forgetAttempt(storage, id);
      router.replace(`/results/${id}`);
    },
    onMissing(id, storage) {
      // The start never reached the server: the next one uses the same id. If there is work all the
      // same, the server lost the attempt: that work stays, and the next start is a new one.
      if (hasWork(storage, id) && storage.getItem(ATTEMPT_KEY) === id) storage.removeItem(ATTEMPT_KEY);
    },
  });

  async function start() {
    const { storage } = entry;
    // Stored before the call, so that trying again after a lost response starts nothing new.
    const remembered = storage.getItem(ATTEMPT_KEY);
    const id = remembered ?? crypto.randomUUID();
    if (!remembered) storage.setItem(ATTEMPT_KEY, id);
    const refused = await entry.start(id);
    if (!refused) return;
    // The remembered attempt is over, or its id isn't this learner's: begin a new one.
    if (refused === "finished") forgetAttempt(storage, id);
    else storage.removeItem(ATTEMPT_KEY);
    if (remembered) return start();
    entry.fail("server");
  }

  return (
    <EntryScreen
      entry={entry}
      title="Listening test"
      intro={listeningIntro}
      questions={questions}
      minutes={minutes}
      extra={extra}
      rules={listeningRules}
      marker="marker:text-listening"
      button="Start the test"
      onStart={start}
    />
  );
}
