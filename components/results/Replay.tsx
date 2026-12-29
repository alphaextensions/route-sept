"use client";

import { useEffect, useRef } from "react";

/** The recording again, as often as wanted. One plays at a time, and closing its question stops it. */
export function Replay({ src, number }: { src: string; number: number }) {
  const player = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const question = player.current?.closest("details");
    const stop = () => question?.open || player.current?.pause();
    question?.addEventListener("toggle", stop);
    return () => question?.removeEventListener("toggle", stop);
  }, []);
  const alone = () => {
    for (const other of document.querySelectorAll("audio")) if (other !== player.current) other.pause();
  };
  return <audio ref={player} controls preload="none" src={src} onPlay={alone} aria-label={`Recording of question ${number}`} className="w-full" />;
}
