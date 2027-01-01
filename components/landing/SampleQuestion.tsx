"use client";

import { useEffect, useRef, useState } from "react";
import { unbroken, withFrench } from "@/components/French";

// Loudness of public/audio/l20.mp3 in 56 equal slices, as a share of the loudest.
const WAVE = [
  8, 57, 56, 70, 81, 72, 90, 81, 89, 8, 67, 75, 69, 90, 82, 85, 58, 41, 8, 93, 80, 54, 81, 71, 74, 60, 44, 8, 84, 67, 48,
  12, 51, 78, 56, 72, 71, 44, 87, 58, 68, 24, 79, 59, 85, 92, 71, 93, 72, 100, 49, 42, 65, 75, 85, 21,
];

type Props = {
  audio: string;
  question: string;
  options: string[];
  /** Position of the option that is right. */
  solution: number;
  because: string;
  said: string;
};

/** One question to try without an account. Nothing is saved. */
export function SampleQuestion({ audio, question, options, solution, because, said }: Props) {
  const player = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [heard, setHeard] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);

  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function follow() {
      const at = player.current;
      if (at?.duration) setHeard(Math.ceil((at.currentTime / at.duration) * WAVE.length));
      frame = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const toggle = () => {
    const at = player.current;
    if (!at) return;
    if (!at.paused) return at.pause();
    setFailed(false);
    at.play().catch((error: Error) => {
      // Pausing before the sound has started also rejects.
      if (error.name !== "AbortError") setFailed(true);
    });
  };

  return (
    <div className="panel p-5 sm:p-8">
      <audio
        ref={player}
        src={audio}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setHeard(WAVE.length);
        }}
      />
      <div className="needs-script flex items-center gap-4 sm:gap-6">
        <button type="button" onClick={toggle} className="play" aria-label={playing ? "Pause the recording" : "Play the recording"}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 4.5v15L20 12Z" />}
          </svg>
        </button>
        <div className="wave" data-playing={playing} aria-hidden="true">
          {WAVE.map((height, i) => (
            <span key={i} data-heard={i < heard} style={{ height: `${height}%` }} />
          ))}
        </div>
      </div>
      <noscript>
        <audio controls src={audio} className="w-full" />
      </noscript>
      {failed && (
        <p className="warning mt-4" role="alert">
          The recording didn’t play. Check your connection and press play again.
        </p>
      )}

      <p id="sample-question" lang="fr" className="mt-7 font-display text-2xl leading-snug font-bold">
        {unbroken(question)}
      </p>
      <div role="group" aria-labelledby="sample-question" className="mt-4 grid gap-2.5 sm:grid-cols-2">
        {options.map((option, i) => {
          const state = chosen === null ? undefined : i === solution ? "solution" : i === chosen ? "missed" : "other";
          return (
            <button key={option} type="button" className="sample-option" data-state={state} lang="fr" aria-disabled={chosen !== null} onClick={() => chosen === null && setChosen(i)}>
              <span lang="fr">{unbroken(option)}</span>
              {state === "solution" && <b lang="en">Right answer</b>}
              {state === "missed" && <b lang="en">Your answer</b>}
            </button>
          );
        })}
      </div>

      <div role="status">
        {chosen !== null && (
          <div className="sample-reason">
            <p className="font-display text-xl font-extrabold">{chosen === solution ? "Yes, that’s it." : "Not this time."}</p>
            <p className="mt-1.5">{withFrench(because)}</p>
          </div>
        )}
      </div>
      {chosen !== null && (
        <div className="mt-4">
          <p className="font-bold">What he says</p>
          <p lang="fr" className="mt-1 text-muted">
            {unbroken(said)}
          </p>
          <button type="button" className="link mt-1 cursor-pointer" onClick={() => setChosen(null)}>
            Answer again
          </button>
        </div>
      )}
    </div>
  );
}
