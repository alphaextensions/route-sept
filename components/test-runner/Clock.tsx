"use client";

import { useEffect, useEffectEvent, useState } from "react";

const LOW_SECONDS = 60;
/** Seconds left at which `onWarning` speaks up, shortest first. The clock itself is never read out unasked. */
const WARNINGS: [number, string][] = [
  [60, "1 minute left."],
  [300, "5 minutes left."],
];

export function Clock({
  deadline,
  now,
  onWarning,
  onEnd,
}: {
  deadline: number;
  now: () => number;
  onWarning?: (text: string) => void;
  onEnd?: () => void;
}) {
  const left = () => Math.max(0, Math.ceil((deadline - now()) / 1000));
  const [seconds, setSeconds] = useState(left);

  const tick = useEffectEvent(() => {
    const current = left();
    if (current === seconds) return;
    setSeconds(current);
    const warning = WARNINGS.find(([limit]) => seconds > limit && current <= limit);
    if (warning) onWarning?.(warning[1]);
    if (current === 0) onEnd?.();
  });
  useEffect(() => {
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, []);

  return (
    <span
      role="timer"
      className={`rounded-lg px-3 py-1 font-display text-lg font-bold whitespace-nowrap tabular-nums ${seconds <= LOW_SECONDS ? "bg-maple-soft text-maple" : "bg-soft"}`}
    >
      <span className="sr-only">Time left </span>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}
