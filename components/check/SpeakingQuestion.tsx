import { useEffect, useEffectEvent, useRef, useState } from "react";
import { unbroken } from "@/components/French";
import type { Speech } from "@/lib/exam/speech";
import { canRecord, createRecorder, type Recorder, type Take } from "./recorder";
import { SoundButton } from "./SoundButton";

type Phase =
  | "ready"
  /** For the microphone. */
  | "asking"
  | "refused"
  | "recording"
  /** The recording is being measured. */
  | "saving"
  | "recorded"
  /** Aloud, without a microphone. */
  | "answering"
  | "answered";

const soon = (seconds: number) => performance.now() + seconds * 1000;

/**
 * One question: hear it, answer it, go on. Mount a new one for each. While the learner speaks, nothing is announced
 * and the focus stays where it is, because the microphone would pick up a screen reader.
 */
export function SpeakingQuestion({
  number,
  question,
  maxSeconds,
  prepareSeconds,
  microphone,
  onMicrophone,
  busy,
  next,
  onNext,
}: {
  number: 1 | 2;
  question: { text: string; audio: string };
  maxSeconds: number;
  /** 0: no time to prepare. */
  prepareSeconds: number;
  /** Whether to offer recording. */
  microphone: boolean;
  onMicrophone: (works: boolean) => void;
  /** The part is being finished. */
  busy: boolean;
  /** The words on the button that goes on. */
  next: string;
  onNext: (speech: Speech | null) => void;
}) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [take, setTake] = useState<Take | null>(null);
  /** The microphone failed, but there is an earlier recording. */
  const [lost, setLost] = useState(false);
  const [soundFailed, setSoundFailed] = useState(false);
  const [sounding, setSounding] = useState(false);
  const [preparing, setPreparing] = useState(prepareSeconds > 0);
  const [prepareUntil] = useState(() => soon(prepareSeconds));
  const [speakUntil, setSpeakUntil] = useState(0);
  /** The last answer went on to the limit. */
  const [timeUp, setTimeUp] = useState(false);

  const box = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  /** The recording being made, and the one that can be played. */
  const current = useRef<Recorder>(null);
  const kept = useRef<Recorder>(null);

  useEffect(
    () => () => {
      current.current?.release();
      kept.current?.release();
      current.current = kept.current = null;
    },
    [],
  );
  useEffect(() => {
    if (phase === "ready") heading.current!.focus();
    else if (phase === "asking" || phase === "answering") main.current!.focus();
    // Moving the focus here is also how the change is announced.
    else if (phase === "refused" || phase === "recorded" || phase === "answered") message.current!.focus();
  }, [phase]);

  const sounds = () => [...box.current!.querySelectorAll("audio")];
  const silence = () => sounds().forEach((sound) => sound.pause());

  async function record() {
    if (busy || current.current) return;
    silence();
    let until = 0;
    const recorder = createRecorder(maxSeconds, async () => {
      const full = until <= soon(1);
      setPhase("saving");
      const made = await recorder.stop();
      if (current.current !== recorder) return;
      current.current = null;
      kept.current = recorder;
      setTake(made);
      setTimeUp(full);
      setPhase("recorded");
    });
    current.current = recorder;
    setLost(false);
    setPhase("asking");
    const outcome = await recorder.start();
    // The learner has left meanwhile.
    if (current.current !== recorder) return;
    if (outcome === "recording") {
      until = soon(maxSeconds);
      kept.current?.release();
      kept.current = null;
      setTake(null);
      setSpeakUntil(until);
      onMicrophone(true);
      setPhase("recording");
      return;
    }
    withoutMicrophone();
  }
  /** Also stops waiting for it: a browser's question can go unseen, or never get an answer. */
  function withoutMicrophone() {
    current.current?.release();
    current.current = null;
    if (take?.url) {
      setLost(true);
      setPhase("recorded");
    } else {
      onMicrophone(false);
      setPhase("refused");
    }
  }

  function answerAloud() {
    if (busy) return;
    silence();
    setSpeakUntil(soon(maxSeconds));
    setPhase("answering");
  }
  function stopAloud(full: boolean) {
    setTimeUp(full);
    setPhase("answered");
  }

  const waiting = phase === "ready" || phase === "refused";
  const speaking = phase === "recording" || phase === "answering";
  const over = phase === "recorded" || phase === "answered";
  const waits = phase === "asking" || phase === "saving";
  const names: Partial<Record<Phase, string>> = { asking: "Waiting for the microphone…", saving: "One moment…" };
  const name = names[phase] ?? (speaking ? "Stop" : microphone ? "Record" : "Start answering");
  function press() {
    if (phase === "recording") void current.current?.stop();
    else if (phase === "answering") stopAloud(false);
    else if (waiting) (microphone ? record : answerAloud)();
  }

  const limitUp = timeUp ? `The ${maxSeconds} seconds are up. ` : "";
  function messageText(): string {
    if (waiting && !microphone) {
      return canRecord()
        ? "We can’t use your microphone. You can still answer aloud with the same time limits, but there is no playback and no feedback. To record, allow the microphone for this site in your browser’s settings, check that no other app is using it, then try again."
        : "This browser can’t record here. You can still answer aloud with the same time limits, but there is no playback and no feedback. To record, open this site in an up-to-date browser, at an address that starts with https.";
    }
    if (lost) return "We can’t use your microphone now. Your last recording is still here.";
    if (phase === "recorded") return limitUp + (take?.url ? "Your answer is recorded." : "Nothing was recorded. You can try again, or go on.");
    if (phase === "answered") return limitUp || "You answered aloud.";
    return "";
  }
  const text = messageText();
  const tryAgain = !microphone && canRecord() && (
    <button type="button" onClick={record} className="btn btn-quiet max-sm:w-full">
      Try the microphone again
    </button>
  );

  return (
    <div
      ref={box}
      className="flex flex-col gap-6"
      // One sound at a time.
      onPlayCapture={({ target }) => {
        sounds().forEach((sound) => sound !== target && sound.pause());
        setSounding(true);
      }}
      onPauseCapture={() => setSounding(sounds().some((sound) => !sound.paused))}
    >
      <div>
        <h1 ref={heading} tabIndex={-1} className="text-4xl sm:text-5xl">
          Question {number} of 2
        </h1>
        <p className="mt-3 text-lg">
          {prepareSeconds > 0 && `You have ${prepareSeconds} seconds to prepare, and you can start earlier. `}
          Speak for up to {maxSeconds} seconds.
        </p>
      </div>
      <div className="note flex flex-col items-start gap-4 py-5">
        <p lang="fr" className="text-2xl font-bold text-balance">
          {unbroken(question.text)}
        </p>
        {/* Keeps its room while the learner speaks, so that nothing moves. */}
        <div className={waiting || over ? "" : "invisible"}>
          <SoundButton src={question.audio} label="Listen to the question" onFail={() => setSoundFailed(true)} />
        </div>
      </div>
      <div role="status" className="empty:hidden">
        {soundFailed && !speaking && <p>The sound didn’t play. You can try again.</p>}
        {/* Not over the question's recording. */}
        {waiting && prepareSeconds > 0 && !preparing && !sounding && (
          <p>Your time to prepare is over. Start when you are ready.</p>
        )}
      </div>
      {waiting && (preparing || (prepareSeconds > 0 && sounding)) && (
        <p className="flex items-center gap-3 text-lg">
          Time to prepare <Countdown until={prepareUntil} onEnd={() => setPreparing(false)} />
        </p>
      )}
      {text && (
        <p ref={message} tabIndex={-1} className={over ? "text-lg font-bold" : "note"}>
          {text}
        </p>
      )}
      {phase === "asking" && <p>If your browser asks, allow the microphone. Recording starts at once.</p>}
      {speaking && (
        <p className="flex items-center gap-3 text-lg font-bold">
          <span aria-hidden="true" className="size-3 rounded-full bg-speaking" />
          <span>{phase === "recording" ? "Recording" : "Speak now"}</span>
          <Countdown until={speakUntil} onEnd={phase === "answering" ? () => stopAloud(true) : undefined} />
        </p>
      )}
      {over ? (
        <>
          <div className="flex flex-wrap gap-3">
            {take?.url && <SoundButton key={take.url} src={take.url} label="Play my recording" onFail={() => setSoundFailed(true)} />}
            <button type="button" onClick={microphone ? record : answerAloud} className="btn btn-quiet px-4">
              {microphone ? "Record again" : "Answer again"}
            </button>
            {tryAgain}
          </div>
          <div>
            <button
              type="button"
              onClick={() => {
                if (!busy) onNext(take?.speech ?? null);
              }}
              aria-disabled={busy}
              className="btn aria-disabled:cursor-default max-sm:w-full"
            >
              {next}
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-3">
          {/* One button through all of this, so that it keeps the focus. */}
          <button ref={main} type="button" onClick={press} aria-disabled={waits} className="btn aria-disabled:cursor-default max-sm:w-full">
            {name}
          </button>
          {waiting && tryAgain}
          {phase === "asking" && (
            <button type="button" onClick={withoutMicrophone} className="btn btn-quiet max-sm:w-full">
              Go on without it
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Never read out unasked, and calm to the end. */
function Countdown({ until, onEnd }: { until: number; onEnd?: () => void }) {
  const left = () => Math.max(0, Math.ceil((until - performance.now()) / 1000));
  const [seconds, setSeconds] = useState(left);
  const tick = useEffectEvent(() => {
    const now = left();
    setSeconds(now);
    if (now === 0) onEnd?.();
  });
  useEffect(() => {
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, []);
  return (
    <span role="timer" className="rounded-lg bg-soft px-3 py-1 font-display text-lg font-bold whitespace-nowrap tabular-nums">
      <span className="sr-only">Time left </span>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}
