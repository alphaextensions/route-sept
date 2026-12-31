"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { onVoices, speaker, voiceStatus, type Line, type Outcome } from "./speak-text";

/** Whether the device can read French aloud. The server can't know. */
export const useVoice = () => useSyncExternalStore(onVoices, voiceStatus, () => "unknown" as const);

/** Reads French aloud. Pressed while it reads, it stops. `onDone`: how it ended. */
export function SpeakButton({
  lines,
  rate,
  small,
  onDone,
  className = "",
  children,
}: {
  lines: Line[];
  rate?: number;
  /** Only the icon shows; the name is for screen readers. */
  small?: boolean;
  onDone?: (outcome: Outcome) => void;
  className?: string;
  children: ReactNode;
}) {
  const [playing, setPlaying] = useState(false);
  async function press() {
    if (playing) return speaker.stop();
    setPlaying(true);
    const outcome = await speaker.speak(lines, rate);
    setPlaying(false);
    onDone?.(outcome);
  }
  const icon = (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor" aria-hidden="true">
      <path d={playing ? "M6 6h12v12H6z" : "M8 5v14l11-7z"} />
    </svg>
  );
  // The name stays the same: a screen reader would read a new one over the voice. That it is playing is the pressed state.
  return small ? (
    <button
      type="button"
      onClick={press}
      aria-pressed={playing}
      className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border-2 border-line text-spruce hover:bg-soft ${className}`}
    >
      {icon}
      <span className="sr-only">{children}</span>
    </button>
  ) : (
    <button type="button" onClick={press} aria-pressed={playing} className={`btn gap-2 ${className}`}>
      {icon}
      {children}
    </button>
  );
}

/** A small button beside a French phrase. Nothing on a device without a French voice. */
export function HearPhrase({ fr }: { fr: string }) {
  if (useVoice() !== "yes") return null;
  return (
    <SpeakButton small lines={[{ text: fr }]} rate={0.9}>
      Listen: <span lang="fr">{fr}</span>
    </SpeakButton>
  );
}
