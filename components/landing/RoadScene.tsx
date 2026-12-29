import type { CSSProperties } from "react";
import {
  angleOf, farRidge, forests, HEIGHT, HORIZON, inward, mountains, nearRidge, NORTH, onDial, outward, road, trafficKeyframes, WIDTH,
} from "./scene";

// Where each skill's needle comes to rest, in levels: gathered around north.
const needles = [
  { colour: "#a2cf62", rest: 7.62 },
  { colour: "#f2b544", rest: 6.38 },
  { colour: "#8fbaff", rest: 6.8 },
  { colour: "#4fd1c5", rest: 7.2 },
];
const levels = [4, 5, 6, 7, 8, 9, 10];
const { x: nx, y: ny } = NORTH;

// Each colour fades into the mist at its foot.
const depths = [
  { id: "far", top: "#3f787d", foot: "#8fb9b4", from: 400, to: 560 },
  { id: "near", top: "#25585f", foot: "#6d9f9d", from: 450, to: 590 },
  { id: "bank-0", top: "#184950", foot: "#4d8483", from: 510, to: 625 },
  { id: "bank-1", top: "#0f363d", foot: "#2b6064", from: 540, to: 700 },
  { id: "bank-2", top: "#061f25", foot: "#0d3037", from: 600, to: 825 },
];

const outwardWaits = [0, 3.1, 7.4, 10.2];
const inwardWaits = [1.6, 6, 11.5];

/** A valley road before sunrise, leading to a compass. Decoration: everything it says is also in the text. */
export function RoadScene() {
  return (
    <svg className="scene" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <style href="landing-traffic" precedence="default">{trafficKeyframes}</style>
      <defs>
        {depths.map(({ id, top, foot, from, to }) => (
          <linearGradient key={id} id={id} gradientUnits="userSpaceOnUse" x1="0" y1={from} x2="0" y2={to}>
            <stop offset="0" stopColor={top} />
            <stop offset="0.55" stopColor={top} />
            <stop offset="1" stopColor={foot} stopOpacity="0" />
          </linearGradient>
        ))}
        <radialGradient id="sunrise">
          <stop offset="0" stopColor="#ffe9c9" />
          <stop offset="0.3" stopColor="#f8cf9f" stopOpacity="0.85" />
          <stop offset="0.62" stopColor="#c9b79c" stopOpacity="0.32" />
          <stop offset="1" stopColor="#7fb3ae" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#cfd8c9" />
          <stop offset="0.12" stopColor="#7fa9a4" />
          <stop offset="0.42" stopColor="#2c6166" />
          <stop offset="1" stopColor="#0b2b32" />
        </linearGradient>
        <linearGradient id="tar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5f8a88" />
          <stop offset="0.35" stopColor="#173f46" />
          <stop offset="1" stopColor="#04161b" />
        </linearGradient>
        <linearGradient id="leaving" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd9a0" />
          <stop offset="0.5" stopColor="#ffab4a" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ff9a2e" stopOpacity="0.25" />
        </linearGradient>
        <linearGradient id="arriving" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#eaf6f3" stopOpacity="0.6" />
          <stop offset="1" stopColor="#d5efe9" stopOpacity="0.18" />
        </linearGradient>
        <radialGradient id="tail-light">
          <stop offset="0" stopColor="#fff0d6" />
          <stop offset="0.22" stopColor="#ffb458" />
          <stop offset="1" stopColor="#ff9a2e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="head-light">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.25" stopColor="#f2fbf9" stopOpacity="0.9" />
          <stop offset="1" stopColor="#d5efe9" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a2f38" stopOpacity="0.86" />
          <stop offset="0.6" stopColor="#0f3d46" stopOpacity="0.72" />
          <stop offset="1" stopColor="#2a5f64" stopOpacity="0.5" />
        </linearGradient>
        <filter id="soft-light" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <radialGradient id="mist">
          <stop offset="0" stopColor="#dbe9e2" stopOpacity="0.62" />
          <stop offset="1" stopColor="#dbe9e2" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx={nx} cy={ny} rx="720" ry="470" fill="url(#sunrise)" />
      <path d={mountains} fill="#5d9091" opacity="0.8" />

      <g>
        <circle cx={nx} cy={ny} r="252" fill="none" stroke="#ffe9c9" strokeWidth="12" opacity="0.55" filter="url(#soft-light)" />
        <circle cx={nx} cy={ny} r="252" fill="url(#glass)" stroke="#fff6e6" strokeWidth="2.5" />
        {Array.from({ length: 31 }, (_, i) => 4 + i / 5).map((level) => {
          const outer = onDial(level, 243);
          const inner = onDial(level, Number.isInteger(level) ? 224 : 235);
          return (
            <line key={level} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} stroke="#fff6e6" opacity={Number.isInteger(level) ? 1 : 0.55} strokeWidth={Number.isInteger(level) ? 3.5 : 1.5} strokeLinecap="round" />
          );
        })}
        {levels.map((level) => {
          const { x, y } = onDial(level, level === 7 ? 186 : 200);
          return (
            <text key={level} x={x} y={level === 4 || level === 10 ? y - 58 : y} className={level === 7 ? "dial-north" : "dial-level"} textAnchor="middle" dominantBaseline="central">
              {level}
            </text>
          );
        })}
        {needles.map(({ colour, rest }, i) => (
          <path
            key={colour}
            className="needle"
            d={`M${nx} ${ny - 150}l6 122-6 28-6-28Z`}
            fill={colour}
            style={{ "--rest": `${angleOf(rest)}deg`, "--start": `${angleOf(4.1 + i * 0.35)}deg`, "--wait": `${i * 0.16}s`, transformOrigin: `${nx}px ${ny}px` } as CSSProperties}
          />
        ))}
      </g>

      <path d={farRidge} fill="url(#far)" />
      <path d={nearRidge} fill="url(#near)" />
      <path d={`M-20 ${HORIZON + 22}Q500 ${HORIZON + 4} ${nx} ${HORIZON + 6}T1460 ${HORIZON + 20}V910H-20Z`} fill="url(#floor)" />

      <path d={road} fill="url(#tar)" />
      <g className="streams">
        <path d={outward} fill="url(#leaving)" />
        <path d={inward} fill="url(#arriving)" />
      </g>
      <ellipse className="mist" cx="860" cy="560" rx="620" ry="34" fill="url(#mist)" />

      <path d={forests[0]} fill="url(#bank-0)" />
      <ellipse className="mist mist-slow" cx="420" cy="622" rx="520" ry="36" fill="url(#mist)" opacity="0.7" />
      <path d={forests[1]} fill="url(#bank-1)" />
      <ellipse className="mist" cx="1330" cy="700" rx="380" ry="40" fill="url(#mist)" opacity="0.4" />

      {outwardWaits.map((wait) => (
        <g key={wait} className="lights" style={{ animationName: "outward", animationDelay: `${wait}s` }}>
          <circle cx="-34" cy="-22" r="40" fill="url(#tail-light)" />
          <circle cx="34" cy="-22" r="40" fill="url(#tail-light)" />
        </g>
      ))}
      {inwardWaits.map((wait) => (
        <g key={wait} className="lights" style={{ animationName: "inward", animationDelay: `${wait}s` }}>
          <circle cx="-34" cy="-22" r="54" fill="url(#head-light)" />
          <circle cx="34" cy="-22" r="54" fill="url(#head-light)" />
        </g>
      ))}

      <path d={forests[2]} fill="url(#bank-2)" />
    </svg>
  );
}
