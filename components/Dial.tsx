import type { CSSProperties } from "react";
import { angleOf, onDial } from "@/components/landing/scene";

const levels = [4, 5, 6, 7, 8, 9, 10];
const centre = { x: 250, y: 250 };
/** Levels off the dial rest just past its ends. */
const place = (level: number) => Math.min(10.15, Math.max(3.85, level));

export type Needle = { name: string; level: number; colour: string };

/** Needles at one level stand side by side, so that each can be seen. */
function fan(needles: Needle[], i: number) {
  const same = needles.filter(({ level }) => level === needles[i].level);
  return (same.indexOf(needles[i]) - (same.length - 1) / 2) * 6;
}

/** The compass whose north is NCLC 7. Decoration: put its levels in the text beside it. */
export function Dial({ needles, className = "" }: { needles: Needle[]; className?: string }) {
  return (
    <svg viewBox="0 0 500 272" className={`dial ${className}`} aria-hidden="true">
      <path d="M8 250a242 242 0 0 1 484 0Z" className="dial-face" />
      {Array.from({ length: 31 }, (_, i) => 4 + i / 5).map((level) => {
        const whole = Number.isInteger(level);
        const outer = onDial(level, 230, centre);
        const inner = onDial(level, whole ? 208 : 220, centre);
        return <line key={level} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} className="dial-mark" strokeWidth={whole ? 4 : 1.5} />;
      })}
      {levels.map((level) => {
        const { x, y } = onDial(level, 176, centre);
        return (
          <text key={level} x={x} y={level === 4 || level === 10 ? y - 14 : y} className="dial-number" data-north={level === 7} textAnchor="middle" dominantBaseline="central">
            {level}
          </text>
        );
      })}
      {needles.map(({ name, level, colour }, i) => (
        <path
          key={name}
          d={`M250 ${needles.length > 1 ? 104 + i * 9 : 100}l8 ${needles.length > 1 ? 146 - i * 9 : 150}h-16Z`}
          className="dial-needle"
          style={{ fill: colour, "--turn": `${angleOf(place(level)) + fan(needles, i)}deg` } as CSSProperties}
        />
      ))}
      <circle cx="250" cy="250" r="15" className="dial-hub" />
    </svg>
  );
}
