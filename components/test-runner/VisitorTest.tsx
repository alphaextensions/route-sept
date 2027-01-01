"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ShortResult } from "@/components/results/ShortResult";
import type { AttemptResult } from "@/lib/attempts/types";
import { EntryScreen, reasonOf, type Phase } from "./entry";
import { PlaceContext, shortTest } from "./place";
import { listeningIntro, listeningRules } from "./TestRunner";
import { createVisitorApi, pageStorage } from "./visitor-api";

/** The short listening test without an account, from the start button to the result. Nothing of it is stored. */
export function VisitorTest({ questions, minutes }: { questions: number; minutes: number }) {
  const [phase, setPhase] = useState<Phase>({ name: "ready", busy: false, notice: null });
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [over, setOver] = useState<{ timeUp: boolean } | null>(null);
  const [api] = useState(() => createVisitorApi(setResult));
  const [storage] = useState(pageStorage);
  const place = useMemo(() => ({ ...shortTest, visitor: { onFinished: (timeUp: boolean) => setOver({ timeUp }) } }), []);

  async function start() {
    setPhase({ name: "ready", busy: true, notice: null });
    try {
      const { attempt, time } = await api.start(crypto.randomUUID());
      setPhase({ name: "running", view: attempt, time, justStarted: true });
    } catch (error) {
      const reason = reasonOf(error);
      setPhase({ name: "ready", busy: false, notice: reason === "finished" ? "server" : reason });
    }
  }

  if (result && over) return <VisitorResult result={result} timeUp={over.timeUp} />;
  return (
    <PlaceContext value={place}>
      <EntryScreen
        entry={{ api, storage, tabStorage: storage, phase }}
        title="Listening test"
        intro={listeningIntro}
        questions={questions}
        minutes={minutes}
        extra={null}
        rules={[...listeningRules, "You need no account, and nothing is saved: keep this page open until you have read your result."]}
        marker="marker:text-listening"
        button="Start the test"
        onStart={start}
      >
        <p>
          Have an account?{" "}
          <Link href={`/sign-in?next=${encodeURIComponent(shortTest.home)}`} className="link">
            Sign in first to save your result
          </Link>
        </p>
      </EntryScreen>
    </PlaceContext>
  );
}

function VisitorResult({ result, timeUp }: { result: AttemptResult; timeUp: boolean }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current!.focus(), []);
  return (
    <ShortResult attempt={result} timeUp={timeUp} titleRef={title}>
      <p>
        This result is not saved.{" "}
        <Link href="/sign-up?next=%2Fstart" className="link">
          Create a free account
        </Link>{" "}
        to save your next results and take the initial test across four skills.
      </p>
    </ShortResult>
  );
}
