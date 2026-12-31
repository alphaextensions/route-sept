import { expect, test } from "vitest";
import { measureSpeech } from "./speech";

const rate = 8000;
type Piece = [seconds: number, loudness: number];

/** A 200 Hz tone for each loud piece, with optional steady noise over everything. */
function samples(pieces: Piece[], noise = 0) {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const values: number[] = [];
  for (const [seconds, loudness] of pieces) {
    for (let i = 0; i < Math.round(seconds * rate); i++) {
      values.push(loudness * Math.sin((2 * Math.PI * 200 * i) / rate) + noise * (2 * random() - 1));
    }
  }
  return Float32Array.from(values);
}

const measure = (pieces: Piece[], noise?: number) => measureSpeech(samples(pieces, noise), rate);

const answer = (voice: number): Piece[] => [[2, 0], [10, voice], [4, 0], [6, voice], [3, 0]];

test("leaves out the silence at both ends and the long pause", () => {
  expect(measure(answer(0.3))).toEqual({ seconds: 16, pauses: 1 });
});

test("a short stop is speech", () => {
  expect(measure([[5, 0.3], [2.5, 0], [5, 0.3]])).toEqual({ seconds: 13, pauses: 0 });
});

test("a pause is long only over 3 seconds", () => {
  expect(measure([[5, 0.3], [3, 0], [5, 0.3]])).toEqual({ seconds: 13, pauses: 0 });
  expect(measure([[5, 0.3], [3.05, 0], [5, 0.3]])).toEqual({ seconds: 10, pauses: 1 });
});

test("the same with steady background noise at a tenth of the voice", () => {
  expect(measure(answer(0.3), 0.03)).toEqual({ seconds: 16, pauses: 1 });
});

test("the same with a quiet voice at 0.01 over silence", () => {
  expect(measure(answer(0.01))).toEqual({ seconds: 16, pauses: 1 });
});

test("a click in a pause does not split it", () => {
  expect(measure([[5, 0.3], [4, 0], [0.05, 0.5], [4, 0], [5, 0.3]])).toEqual({ seconds: 10, pauses: 1 });
});

test("silence, steady noise alone, a single 50 ms click and no samples give null", () => {
  expect(measure([[5, 0]])).toBeNull();
  expect(measure([[5, 0]], 0.03)).toBeNull();
  expect(measure([[0.5, 0], [0.05, 0.5], [0.5, 0]])).toBeNull();
  expect(measureSpeech(new Float32Array(), rate)).toBeNull();
});
