import { useEffect, useRef, useState } from "react";

/** Plays a recording from its start, as often as the learner likes. Pressed while it plays, it stops. `onFail`: whether it failed. */
export function SoundButton({ src, label, onFail }: { src: string; label: string; onFail: (failed: boolean) => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const element = audio.current!;
    // Taken off the page, it would go on playing.
    return () => element.pause();
  }, []);

  function press() {
    const element = audio.current!;
    if (!element.paused) return element.pause();
    // Said again if it fails again.
    onFail(false);
    if (element.error) element.load();
    element.currentTime = 0;
    element.play().catch((error: Error) => {
      // Stopped before it began.
      if (error.name === "AbortError") return;
      element.pause();
      onFail(true);
    });
  }
  return (
    <>
      <audio ref={audio} src={src} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      {/* The name stays the same: a screen reader would read a new one over the recording. */}
      <button type="button" onClick={press} className="btn btn-quiet gap-2 px-4">
        <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor" aria-hidden="true">
          <path d={playing ? "M6 6h12v12H6z" : "M8 5v14l11-7z"} />
        </svg>
        {label}
      </button>
    </>
  );
}
