"use client";

import { useEffect, useRef, useState } from "react";

const SLOW_MS = 8_000;
const messages = {
  ready: "Press play. You hear it once, then the question appears.",
  loading: "Loading…",
  playing: "Playing…",
  paused: "Paused. Press play to carry on.",
};

/**
 * Plays a recording once. The browser may pause it (a phone call, unplugged headphones), and then it
 * can be carried on but never restarted. Nothing here is read out: a voice would cover the recording.
 */
export function AudioPlayer({
  address,
  onStart,
  onEnd,
  onFail,
}: {
  address: () => string;
  onStart: () => void;
  onEnd: () => void;
  onFail: () => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const failed = useRef(false);
  const [status, setStatus] = useState<keyof typeof messages>("ready");
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const element = audio.current;
    return () => element?.pause();
  }, []);
  useEffect(() => {
    if (status !== "loading") return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [status]);

  function fail() {
    if (failed.current) return;
    failed.current = true;
    audio.current?.pause();
    onFail();
  }
  function play() {
    if (status === "loading" || status === "playing") return;
    const element = audio.current!;
    if (!element.src) element.src = address();
    setStatus("loading");
    element.play().catch((error: Error) => {
      if (error.name === "NotAllowedError") setStatus(started.current ? "paused" : "ready");
      else if (error.name !== "AbortError") fail();
    });
  }

  const busy = status === "loading" || status === "playing";
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 rounded-2xl bg-soft p-4">
      <audio
        ref={audio}
        preload="none"
        onPlaying={() => {
          setStatus("playing");
          if (started.current) return;
          started.current = true;
          onStart();
        }}
        onWaiting={() => setStatus("loading")}
        onPause={({ currentTarget }) => {
          if (!currentTarget.ended && !failed.current) setStatus("paused");
        }}
        onTimeUpdate={({ currentTarget: { currentTime, duration } }) => {
          if (duration) bar.current!.style.width = `${(currentTime / duration) * 100}%`;
        }}
        onEnded={onEnd}
        onError={fail}
      />
      {/* Not `disabled` while it plays, which would drop the keyboard focus. */}
      <button
        type="button"
        onClick={play}
        aria-disabled={busy}
        aria-label={status === "paused" ? "Carry on with the recording" : "Play the recording"}
        aria-describedby="recording-status"
        className="grid size-15 cursor-pointer place-items-center rounded-full bg-spruce text-on-spruce hover:brightness-110 aria-disabled:cursor-default aria-disabled:opacity-40"
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
      </button>
      <div>
        <p id="recording-status">{messages[status]}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <div ref={bar} className="h-full w-0 bg-listening" />
        </div>
      </div>
      {slow && (
        <div className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p>The recording is slow to load.</p>
          <button type="button" onClick={fail} className="btn btn-quiet">
            Read the transcript instead
          </button>
        </div>
      )}
    </div>
  );
}
