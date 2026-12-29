/** The geometry of the landing page's valley road. Pure and seeded, so every render draws the same scene. */

export const WIDTH = 1440;
export const HEIGHT = 900;
export const HORIZON = 520;
/** The compass rises where the road meets the horizon. */
export const NORTH = { x: 980, y: HORIZON };

const FAR = 20;
const HALF_WIDTH = 170;
const round = (n: number) => Math.round(n * 10) / 10;

/** A point on the road's centre line: u = 0 is at our feet, u = 1 at the horizon. */
function roadAt(u: number) {
  const scale = FAR ** -u;
  return {
    x: NORTH.x - 230 * scale + Math.sin(u * 2.6 * Math.PI) * 400 * scale ** 0.75,
    y: HORIZON + 400 * scale,
    scale,
    half: HALF_WIDTH * scale,
  };
}
const roadBeside = (y: number) => roadAt(-Math.log((y - HORIZON) / 400) / Math.log(FAR));

/** A strip along the road. `middle` and `share` are in half road widths. */
function strip(middle: number, share: number) {
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= 70; i++) {
    const { x, y, half } = roadAt(-0.03 + (1.03 * i) / 70);
    left.push(`${round(x + half * (middle - share))} ${round(y)}`);
    right.unshift(`${round(x + half * (middle + share))} ${round(y)}`);
  }
  return `M${[...left, ...right].join("L")}Z`;
}
export const road = strip(0, 1);
export const outward = strip(0.48, 0.13);
export const inward = strip(-0.48, 0.13);

/** Keyframes that carry a pair of lights along one lane, towards the horizon or back. */
function journey(name: string, lane: number, back: boolean) {
  const stops = Array.from({ length: 29 }, (_, i) => {
    const { x, y, half, scale } = roadAt(-0.05 + (1.03 * (back ? 28 - i : i)) / 28);
    return `${round((i / 28) * 100)}%{transform:translate(${round(x + half * lane)}px,${round(y)}px) scale(${scale.toFixed(3)})}`;
  });
  return `@keyframes ${name}{${stops.join("")}}`;
}
export const trafficKeyframes = journey("outward", 0.48, false) + journey("inward", -0.48, true);

/** Mulberry32: a small seeded random number generator. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

// The left half of a spruce, from the foot to the tip, in shares of its width and height.
const branches = [[-0.5, 0.06], [-0.2, 0.3], [-0.37, 0.29], [-0.14, 0.53], [-0.25, 0.52], [-0.07, 0.76], [-0.13, 0.75], [0, 1]];

function spruce(x: number, y: number, height: number) {
  const width = height * 0.4;
  const points = height < 24 ? [[-0.4, 0], [0, 1]] : branches;
  const mirrored = points.slice(0, -1).reverse().map(([across, up]) => [-across, up]);
  return [...points, ...mirrored].map(([across, up]) => [x + across * width, y - up * height]);
}

/** A closed path in whole steps from point to point: a third of the size of full coordinates. */
function compact(points: number[][]) {
  let [x, y] = points[0].map(Math.round);
  let path = `M${x} ${y}l`;
  for (const point of points.slice(1)) {
    const [toX, toY] = point.map(Math.round);
    if (toX === x && toY === y) continue;
    path += `${toX - x < 0 || path.endsWith("l") ? "" : " "}${toX - x}${toY - y < 0 ? "" : " "}${toY - y}`;
    [x, y] = [toX, toY];
  }
  return `${path}z`;
}

type Forest = { seed: number; from: number; to: number; foot: number; tall: number; ground: (x: number) => number; size?: (x: number) => number; taper?: number };

/**
 * The outline of a forest: trees standing side by side on a slope, closed below at `foot`.
 * `taper` slants the end (or, when negative, the start), so that a wood runs out instead of being cut off.
 */
export function forest({ seed, from, to, foot, tall, ground, size = () => 1, taper = 0 }: Forest) {
  const random = seeded(seed);
  const outline = [[from - Math.min(0, taper), foot], [from, ground(from)]];
  for (let x = from; x < to; ) {
    const height = tall * size(x) * (0.55 + random() * 0.65);
    outline.push(...spruce(x, ground(x), height));
    x += Math.max(4, height * (0.13 + random() * 0.17));
  }
  outline.push([to, ground(to)], [to - Math.max(0, taper), foot]);
  return compact(outline);
}

/** A ridge across the whole view that dips towards the compass. */
function ridge(seed: number, base: number, rise: number, tall: number) {
  const ground = (x: number) => {
    const away = Math.min(1, Math.abs(x - NORTH.x) / 820);
    return base - rise * away ** 0.85 + Math.sin(x / 97 + seed) * 7 + Math.sin(x / 41 + seed * 3) * 3;
  };
  return forest({ seed, from: -20, to: WIDTH + 20, foot: base + 60, tall, ground });
}
export const farRidge = ridge(3, 532, 120, 13);
export const nearRidge = ridge(8, 540, 74, 25);

/** Both sides of the valley at one distance. The trees grow taller away from the road. */
function banks(seed: number, foot: number, rise: number, tall: number, gap: number) {
  const { x: middle, half } = roadBeside(foot);
  const left = middle - half * 1.15 - gap;
  const right = middle + half * 1.15 + gap;
  const reach = (x: number) => Math.min(1, Math.max(0, x < middle ? left - x : x - right) / 420);
  const shared = {
    foot: foot + 50,
    tall,
    ground: (x: number) => foot - rise * reach(x),
    size: (x: number) => 0.4 + 0.6 * reach(x) ** 0.6,
  };
  return forest({ seed, from: -30, to: left, taper: 260, ...shared }) + forest({ seed: seed + 1, from: right, to: WIDTH + 30, taper: -260, ...shared });
}
export const forests = [banks(21, 585, 40, 52, 16), banks(33, 655, 62, 98, 30), banks(47, 775, 70, 178, 60)];

/** Far mountains, as [x, y] corners. */
export const mountains =
  "M-20 540V400L60 352 118 384 206 306 262 352 318 322 420 404 486 372 580 446 660 430 760 494 860 508 980 516 1090 506 1160 470 1216 484 1296 392 1350 430 1404 378 1460 420V540Z";

/** The angle of a level on the compass: 4 is west, 7 is north, 10 is east. */
export const angleOf = (level: number) => (level - 7) * 30;

export function onDial(level: number, radius: number, centre = NORTH) {
  const angle = (angleOf(level) * Math.PI) / 180;
  return { x: round(centre.x + Math.sin(angle) * radius), y: round(centre.y - Math.cos(angle) * radius) };
}
