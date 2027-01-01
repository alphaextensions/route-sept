import { useEffect, useEffectEvent, useRef, useState } from "react";
import { unbroken } from "@/components/French";
import { cueAt, replyTo, scriptPlace, type ExaminerScript } from "@/lib/exam/examiner";
import { speaker } from "./speak-text";

const TICK_MS = 250;
/** Between two replies at least, so that a key held down doesn't use them up. */
const REPLY_MS = 1_000;
/** A device that never says that it has finished doesn't keep the learner from asking on. */
const LONGEST_REPLY_MS = 8_000;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * What the examiner of a script says while the learner speaks, aloud and as text. Shown only while the task's clock runs: mounting it
 * starts the script. `until`: the end of that clock, by `performance.now()`. It is announced to a screen reader only when the device
 * has no voice for it, because the microphone would pick it up.
 */
export function ScriptedExaminer({ script, seconds, until }: { script: ExaminerScript; seconds: number; until: number }) {
  const [said, setSaid] = useState<{ index: number; text: string } | null>(null);
  const [talking, setTalking] = useState(false);
  const [silent, setSilent] = useState(false);
  /** The line being said or said last. */
  const latest = useRef(-1);
  const box = useRef<HTMLDivElement>(null);

  async function say(index: number, text: string) {
    latest.current = index;
    setSaid({ index, text });
    setSilent(false);
    setTalking(true);
    const [outcome] = await Promise.all([Promise.race([speaker.speak([{ text }]), wait(LONGEST_REPLY_MS)]), wait(REPLY_MS)]);
    if (latest.current !== index) return;
    setTalking(false);
    setSilent(outcome === "failed");
  }
  const tick = useEffectEvent(() => {
    if (script.kind === "replies") return;
    const index = cueAt(script.cues, seconds - (until - performance.now()) / 1000);
    if (index > latest.current) void say(index, script.cues[index].text);
  });
  useEffect(() => {
    tick();
    const timer = setInterval(tick, TICK_MS);
    return () => {
      clearInterval(timer);
      latest.current = -1;
      speaker.stop();
    };
  }, []);
  // The clock runs on, so each line comes into view by itself.
  useEffect(() => {
    box.current?.scrollIntoView({ block: "start" });
  }, [said?.index]);

  if (!said && script.kind !== "replies") return null;
  return (
    <div ref={box} data-examiner className="-scroll-mt-16 grid justify-items-start gap-2">
      {said && (
        <>
          <p className="font-bold">{scriptPlace(script, said.index)}</p>
          <p lang="fr" className="text-2xl font-bold text-balance [@media(max-height:31.99rem)]:text-lg [@media(max-height:31.99rem)]:leading-snug">
            {unbroken(said.text)}
          </p>
        </>
      )}
      <p role="status" lang="fr" className="sr-only">
        {silent && said?.text}
      </p>
      {script.kind === "replies" && (
        <button
          type="button"
          onClick={() => {
            if (!talking) void say(latest.current + 1, replyTo(script.replies, latest.current + 1));
          }}
          aria-disabled={talking}
          className="btn aria-disabled:cursor-default max-sm:w-full"
        >
          I’ve asked my question
        </button>
      )}
    </div>
  );
}
