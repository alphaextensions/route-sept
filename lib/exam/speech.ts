export type Speech = { seconds: number; pauses: number };

const frameSeconds = 0.05;
const minRunSeconds = 0.1;
const longPauseSeconds = 3;
const minFloor = 0.0005;
const minSoundSeconds = 1;

/** Without the digital silence at both ends, from before the microphone was on: it says nothing about the room's noise. */
function withoutZeros(samples: Float32Array): Float32Array {
  const start = samples.findIndex((sample) => sample !== 0);
  return start < 0 ? new Float32Array() : samples.subarray(start, samples.findLastIndex((sample) => sample !== 0) + 1);
}

/** RMS of each frame. The last one counts when it is at least half full. */
function loudness(samples: Float32Array, frameLength: number): number[] {
  return Array.from({ length: Math.round(samples.length / frameLength) }, (_, i) => {
    const frame = samples.subarray(i * frameLength, (i + 1) * frameLength);
    return Math.sqrt(frame.reduce((sum, sample) => sum + sample ** 2, 0) / frame.length);
  });
}

/** Approximate speaking time and long pauses, judged against the recording's own noise. Null: can't be measured. */
export function measureSpeech(recording: Float32Array, sampleRate: number): Speech | null {
  const samples = withoutZeros(recording);
  if (samples.length < minSoundSeconds * sampleRate) return null;
  const frameLength = Math.round(sampleRate * frameSeconds);
  const frames = loudness(samples, frameLength);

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
