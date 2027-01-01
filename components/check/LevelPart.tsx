"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo } from "react";
import { forgetAttempt } from "@/components/test-runner/attempt-session";
import { EntryScreen, useEntry } from "@/components/test-runner/entry";
import { PlaceContext, type Place } from "@/components/test-runner/place";
import type { ExtraTime } from "@/lib/exam/extra-time";
import { partNames, partPath } from "./parts";

const parts = {
  listening: {
    paper: "L",
    intro: "Recordings from easy to hard, at the pace of the real exam.",
    rules: ["Each recording plays once. Then the question appears.", "Use headphones if you can, and find a quiet place."],
    marker: "marker:text-listening",
  },
  reading: {
    paper: "R",
    intro: "Short texts from easy to hard, at the pace of the real exam.",
    rules: ["Each text has one question. You can’t go back to an earlier one."],
    marker: "marker:text-reading",
  },
} as const;
const clockRules = [
  "The clock starts when you press the button, and doesn’t stop if you leave.",
  "If the time runs out, the answers you gave still count.",
];

/** Listening or reading in the initial test: one attempt, whose id the server chose. Mount a new one for each. */
export function LevelPart({
  userId,
  part,
  attemptId,
  questions,
  minutes,
  extra,
}: {
  userId: string;
  part: keyof typeof parts;
  attemptId: string;
  questions: number;
  minutes: number;
  extra: ExtraTime;
}) {
  const router = useRouter();
  const { paper, intro, rules, marker } = parts[part];
  const name = partNames[part];

  /** The part is over, perhaps on another device: the overview knows what comes next. */
  function goOn() {
    router.replace("/start");
    router.refresh();
  }
  const entry = useEntry(userId, {
    find: useCallback(() => attemptId, [attemptId]),
    onFinished(id, storage) {
      forgetAttempt(storage, id);
      goOn();
    },
  });

  const place = useMemo<Place>(
    () => ({
      home: partPath(part),
      stillRunning: `${name} is still running`,
      lastButton: `Finish ${part}`,
      done: "Saving your answers…",
      ready: { text: `${name} is done.`, link: "Go on with the test" },
      after: (_, timeUp) => `/start${timeUp ? "?time=up" : ""}`,
    }),
    [name, part],
  );

  return (
    <PlaceContext value={place}>
      <EntryScreen
        entry={entry}
        title={name}
        intro={intro}
        questions={questions}
        minutes={minutes}
      extra={extra}
        rules={[...rules, ...clockRules]}
        marker={marker}
        button={`Start ${part}`}
        onStart={async () => {
          if (await entry.start(attemptId, { paper, setKind: "level" })) goOn();
        }}
      />
    </PlaceContext>
  );
}
