export type Speech = { seconds: number; pauses: number };

const frameSeconds = 0.05;
const minRunSeconds = 0.1;
const longPauseSeconds = 3;
const minFloor = 0.0005;

/** RMS of each whole frame. */
function loudness(samples: Float32Array, frameLength: number): number[] {
  return Array.from({ length: Math.floor(samples.length / frameLength) }, (_, i) => {
    let sum = 0;
    for (let j = i * frameLength; j < (i + 1) * frameLength; j++) sum += samples[j] ** 2;
    return Math.sqrt(sum / frameLength);
  });
}

/** Approximate speaking time and long pauses, judged against the recording's own noise. Null: can't be measured. */
export function measureSpeech(samples: Float32Array, sampleRate: number): Speech | null {
  const frameLength = Math.round(sampleRate * frameSeconds);
  const frames = loudness(samples, frameLength);
  if (!frames.length) return null;

  const sorted = [...frames].sort((a, b) => a - b);
  const percentile = (p: number) => sorted[Math.floor(p * (sorted.length - 1))];
  const floor = Math.max(percentile(0.1), minFloor);
  const peak = percentile(0.98);
  if (peak < 2.5 * floor) return null;
  const threshold = Math.sqrt(floor * peak);

  const seconds = (count: number) => (count * frameLength) / sampleRate;
  const runs: { start: number; end: number }[] = [];
  let start: number | null = null;
  // One step past the last frame closes a run that reaches the end.
  for (let i = 0; i <= frames.length; i++) {
    if (frames[i] > threshold) start ??= i;
    else if (start !== null) {
      if (seconds(i - start) >= minRunSeconds) runs.push({ start, end: i });
      start = null;
    }
  }
  if (!runs.length) return null;

  const longPauses = runs
    .slice(1)
    .map((run, i) => seconds(run.start - runs[i].end))
    .filter((gap) => gap > longPauseSeconds);
  const spoken = seconds(runs[runs.length - 1].end - runs[0].start) - longPauses.reduce((a, b) => a + b, 0);
  return { seconds: Math.max(1, Math.round(spoken)), pauses: longPauses.length };
}
