import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { unbroken } from "@/components/French";
import { createInterview, interviewWords, NO_REPLIES, timeText, type ExaminerQuestion, type InterviewState } from "@/components/course/interview";
import { ScriptedExaminer } from "@/components/course/ScriptedExaminer";
import { speaker } from "@/components/course/speak-text";
import { FOLLOWS_A_SCRIPT, scriptIntro, type ExaminerScript } from "@/lib/exam/examiner";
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

/** A recording in this page's memory, to play later. */
export type KeptRecording = { url: string; release: () => void };

const HIDDEN_START_MS = 2_000;

/** More than asking one question can take, so that the recorder never stops before the last answer. */
const ASKING_SECONDS = 20;
const askAloud = (text: string) => speaker.speak([{ text }]);

const soon = (seconds: number) => performance.now() + seconds * 1000;

/**
 * One question: hear it, answer it, go on. Mount a new one for each. While the learner speaks, nothing is announced
 * and the focus stays where it is, because the microphone would pick up a screen reader.
 */
export function SpeakingQuestion({
  title,
  heading: Heading = "h1",
  question,
  interview,
  script,
  replies = false,
  maxSeconds,
  prepareSeconds,
  microphone,
  onMicrophone,
  busy,
  next,
  onNext,
  ideas,
  skip,
  afterwards,
  exam = false,
}: {
  title: string;
  /** Its level on the page. */
  heading?: "h1" | "h2";
  /** `audio`: its recording, if there is one. */
  question: { text: string; audio?: string };
  /** The examiner's questions, asked one after the other while the learner is recorded. Each has its own time, so `maxSeconds` isn't used. */
  interview?: ExaminerQuestion[];
  /** An examiner on the one clock of the task, `maxSeconds`: asks, replies or cuts in while the learner is recorded. In place of `interview`. */
  script?: ExaminerScript;
  /** The learner is the one who asks, so `interview` holds the examiner's replies. Without it nobody replies, and the page says so. */
  replies?: boolean;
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
  /** `kept`: in an exam, the recording is now the caller's to release. */
  onNext: (speech: Speech | null, kept: KeptRecording | null) => void;
  /** One take, and no playback before the end of the exam. A recording that failed can be made again. */
  exam?: boolean;
  /** Shown until the learner has answered. */
  ideas?: ReactNode;
  /** A way on without an answer, until there is one. */
  skip?: ReactNode;
  /** Shown once the learner has answered. */
  afterwards?: (speech: Speech | null) => ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [take, setTake] = useState<Take | null>(null);
  /** The learner has answered without a microphone. */
  const [aloud, setAloud] = useState(false);
  /** The microphone failed, but there is an earlier answer. */
  const [lost, setLost] = useState(false);
  const [soundFailed, setSoundFailed] = useState(false);
  const [sounding, setSounding] = useState(false);
  const [preparing, setPreparing] = useState(prepareSeconds > 0);
  const [prepareUntil] = useState(() => soon(prepareSeconds));
  const [speakUntil, setSpeakUntil] = useState(0);
  /** Why the last answer ended, unless the learner stopped it. */
  const [ending, setEnding] = useState<"limit" | "hidden" | null>(null);

  const [asking, setAsking] = useState<InterviewState | null>(null);
  /** The question that was being answered when the interview stopped before its last one. */
  const [stoppedAt, setStoppedAt] = useState<number | null>(null);

  const words = interview && interviewWords(interview, replies);

  const box = useRef<HTMLDivElement>(null);
  /** The interview has come to its end, so the recording that stops now is complete. */
  const complete = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  /** What the examiner says now, with the clock and "Stop" right under it. */
  const examiner = useRef<HTMLDivElement>(null);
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
    else if (phase === "asking") main.current!.focus();
    // Going to the button would leave the question of an examiner out of sight.
    else if (phase === "answering") main.current!.focus({ preventScroll: !!interview });
    // Moving the focus here is also how the change is announced.
    else if (phase === "refused" || phase === "recorded" || phase === "answered") message.current!.focus();
  }, [phase, interview]);
  // Its answer has a time limit, so each question comes into view by itself.
  useEffect(() => {
    examiner.current?.scrollIntoView({ block: "start" });
  }, [asking?.index]);

  useEffect(() => {
    if (phase !== "recording") return;
    // The microphone never runs on unseen.
    const stopUnseen = () => {
      if (document.visibilityState === "hidden") void current.current?.stop();
    };
    document.addEventListener("visibilitychange", stopUnseen);
    // On some phones the question for the microphone hides the page, until a moment after it is answered.
    const timer = setTimeout(stopUnseen, HIDDEN_START_MS);
    return () => {
      document.removeEventListener("visibilitychange", stopUnseen);
      clearTimeout(timer);
    };
  }, [phase]);

  const onAsked = useEffectEvent(() => {
    complete.current = true;
    setStoppedAt(null);
    if (phase === "answering") stopAloud(true);
    else void current.current?.stop();
  });
  const speakingNow = phase === "recording" || phase === "answering";
  useEffect(() => {
    if (!speakingNow || !interview) return;
    complete.current = false;
    const talk = createInterview({ questions: interview, ask: askAloud, onChange: (state) => {
      setAsking(state);
      setStoppedAt(state.index + 1);
    }, onEnd: onAsked });
    talk.start();
    return () => {
      talk.stop();
      speaker.stop();
      setAsking(null);
    };
  }, [speakingNow, interview]);

  const sounds = () => [...box.current!.querySelectorAll("audio")];
  const silence = () => sounds().forEach((sound) => sound.pause());

  async function record() {
    if (busy || current.current) return;
    silence();
    let until = 0;
    const longest = interview ? interview.reduce((sum, { seconds }) => sum + seconds + ASKING_SECONDS, 0) : maxSeconds;
    const recorder = createRecorder(longest, async () => {
      const why = complete.current || until <= soon(1) ? "limit" : document.visibilityState === "hidden" ? "hidden" : null;
      setPhase("saving");
      const made = await recorder.stop();
      if (current.current !== recorder) return;
      current.current = null;
      kept.current = recorder;
      setTake(made);
      setEnding(why);
      setPhase("recorded");
    });
    current.current = recorder;
    setLost(false);
    setPhase("asking");
    const outcome = await recorder.start();
    // The learner has left meanwhile.
    if (current.current !== recorder) return;
    if (outcome === "recording") {
      until = soon(longest);
      kept.current?.release();
      kept.current = null;
      setTake(null);
      setAloud(false);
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
    if (take?.url || aloud) {
      setLost(true);
      setPhase(aloud ? "answered" : "recorded");
    } else {
      onMicrophone(false);
      setPhase("refused");
    }
  }

  function answerAloud() {
    if (busy) return;
    silence();
    setLost(false);
    setSpeakUntil(soon(maxSeconds));
    setPhase("answering");
  }
  function stopAloud(full: boolean) {
    setEnding(full ? "limit" : null);
    setAloud(true);
    setPhase("answered");
  }

  function goOn() {
    const recorder = exam && take?.url ? kept.current : null;
    if (recorder) kept.current = null;
    onNext(take?.speech ?? null, recorder && { url: take!.url, release: recorder.release });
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

  const ended =
    ending === "limit"
      ? words
        ? words.end
        : `The ${timeText(maxSeconds)} are up. `
      : ending === "hidden"
        ? "The recording stopped when this page was out of sight. "
        : "";
  const early = interview && stoppedAt !== null && stoppedAt < interview.length ? `You stopped at ${replies ? "reply" : "question"} ${stoppedAt} of ${interview.length}, so the others didn’t come. ` : "";
  function messageText(): string {
    if (waiting && !microphone) {
      return canRecord()
        ? "We can’t use your microphone. You can still answer aloud with the same time limits, but there is no playback and no feedback. To record, allow the microphone for this site in your browser’s settings, check that no other app is using it, then try again."
        : "This browser can’t record here. You can still answer aloud with the same time limits, but there is no playback and no feedback. To record, open this site in an up-to-date browser, at an address that starts with https.";
    }
    if (phase === "recorded") {
      if (lost) return "We can’t use your microphone now. Your last recording is still here.";
      if (!take?.url) return `${ended}Nothing was recorded. You can record it again or go on.`;
      return ended + early + (take.speech ? "Your answer is recorded." : "We couldn’t measure this one. You can record it again or go on.");
    }
    if (phase === "answered") {
      if (lost) return "We can’t use your microphone. You can still go on with the answer you gave aloud.";
      return ended + early || "You answered aloud.";
    }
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
        <Heading ref={heading} tabIndex={-1} className={Heading === "h1" ? "text-4xl sm:text-5xl" : "text-2xl"}>
          {title}
        </Heading>
        <p className="mt-3 text-lg">
          {prepareSeconds > 0 && `You have ${timeText(prepareSeconds)} to prepare, and you can start earlier. `}
          {words
            ? words.intro
            : `Speak for up to ${timeText(maxSeconds)}.`}
          {script && ` ${scriptIntro(script)}`}
        </p>
        {replies && !words && !script && <p className="note mt-3">{NO_REPLIES}</p>}
      </div>
      <div className="note flex flex-col items-start gap-4 py-5">
        <p lang="fr" className="text-2xl font-bold text-balance whitespace-pre-line">
          {unbroken(question.text)}
        </p>
        {/* Keeps its room while the learner speaks, so that nothing moves. */}
        {question.audio && (
          <div className={waiting || over ? "" : "invisible"}>
            <SoundButton src={question.audio} label="Listen to the question" onFail={setSoundFailed} />
          </div>
        )}
      </div>
      {asking && interview && words && (
        <div ref={examiner} data-examiner className="-scroll-mt-16 grid gap-2">
          <p className="font-bold">{words.place(asking.index)}</p>
          <p lang="fr" className="text-2xl font-bold text-balance [@media(max-height:31.99rem)]:text-lg [@media(max-height:31.99rem)]:leading-snug">
            {unbroken(interview[asking.index].text)}
          </p>
          {/* Read out by a screen reader only when the device has no voice for it. */}
          <p role="status" lang="fr" className="sr-only">
            {asking.silent && interview[asking.index].text}
          </p>
        </div>
      )}
      {speaking && script && <ScriptedExaminer script={script} seconds={maxSeconds} until={speakUntil} />}
      {!over && !speaking && ideas}
      {/* Always there, or a screen reader could miss the first message. Empty, it takes no room. */}
      <div role="status" className="empty:sr-only">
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
          {!words ? (
            <Countdown until={speakUntil} onEnd={phase === "answering" ? () => stopAloud(true) : undefined} />
          ) : asking?.until ? (
            <>
              <span className="font-normal">{words.turn}</span>
              <Countdown key={asking.until} until={asking.until} />
            </>
          ) : (
            <span className="font-normal">{asking?.silent ? words.read : words.listen}</span>
          )}
        </p>
      )}
      {over ? (
        <>
          {(!exam || (!take?.url && !aloud)) && <div className="flex flex-wrap gap-3">
            {take?.url && <SoundButton key={take.url} src={take.url} label="Play my recording" onFail={setSoundFailed} />}
            <button type="button" onClick={microphone ? record : answerAloud} className="btn btn-quiet px-4">
              {microphone ? "Record again" : "Answer again"}
            </button>
            {tryAgain}
          </div>}
          {(script || interview) && <p>{FOLLOWS_A_SCRIPT}</p>}
          {afterwards?.(take?.speech ?? null)}
          <div className="step-main">
            <button
              type="button"
              onClick={() => {
                if (!busy) goOn();
              }}
              aria-disabled={busy}
              className="btn aria-disabled:cursor-default max-sm:w-full"
            >
              {next}
            </button>
          </div>
        </>
      ) : (
        <div className="step-row flex flex-wrap items-center gap-3">
          {/* In sight while the learner speaks. Before that it would cover the task. */}
          <div className={speaking || waits ? "step-main max-sm:w-full" : "max-sm:w-full"}>
            {/* One button through all of this, so that it keeps the focus. */}
            <button ref={main} type="button" onClick={press} aria-disabled={waits} className="btn aria-disabled:cursor-default max-sm:w-full">
              {name}
            </button>
          </div>
          {waiting && tryAgain}
          {phase === "asking" && (
            <button type="button" onClick={withoutMicrophone} className="btn btn-quiet max-sm:w-full">
              Go on without it
            </button>
          )}
          {skip}
        </div>
      )}
      {/* Under the clock and the button, so that they stay beside the question. */}
      {speaking && ideas}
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
