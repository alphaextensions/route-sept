import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSpeaker, frenchVoices, sentencesOf, voiceFor } from "./speak-text";

const voice = (lang: string, name = lang) => ({ lang, name }) as SpeechSynthesisVoice;

class Utterance {
  voice?: SpeechSynthesisVoice;
  lang = "";
  pitch = 1;
  rate = 1;
  onstart?: () => void;
  onend?: () => void;
  onerror?: (event: { error: string }) => void;
  constructor(readonly text: string) {}
}
/** A device that says what it is told only when the test lets it. */
function device(voices = [voice("fr-CA")]) {
  const events = new EventTarget();
  let queue: Utterance[] = [];
  const spoken: Utterance[] = [];
  return {
    spoken,
    getVoices: () => voices,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    /** Some devices list their voices only after a moment. */
    list(more: SpeechSynthesisVoice[]) {
      voices = more;
      events.dispatchEvent(new Event("voiceschanged"));
    },
    speak(utterance: Utterance) {
      queue.push(utterance);
      spoken.push(utterance);
    },
    /** As browsers do, tells the utterances it drops, later. */
    cancel() {
      const dropped = queue;
      queue = [];
      void Promise.resolve().then(() => dropped.forEach(({ onerror }) => onerror?.({ error: "interrupted" })));
    },
    resume() {},
    start: () => queue[0].onstart?.(),
    end: () => queue.shift()!.onend?.(),
    fail: () => queue.shift()!.onerror?.({ error: "synthesis-failed" }),
  };
}
const speakerOn = (synth: ReturnType<typeof device>) => createSpeaker(() => synth as unknown as SpeechSynthesis);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a voice from Canada comes first, then France, then any French one, however the device writes it", () => {
  const voices = [voice("en-US"), voice("fr-BE"), voice("fr_FR"), voice("fr"), voice("fr_CA"), voice("frp-IT")];
  expect(frenchVoices(voices).map(({ lang }) => lang)).toEqual(["fr_CA", "fr_FR", "fr-BE", "fr"]);
});

test("a man and a woman sound different, with two voices or with one", () => {
  const both = [voice("fr-CA", "Amélie"), voice("fr-FR", "Thomas")];
  expect(voiceFor(both, "M")).toEqual({ voice: both[1], pitch: 1 });
  expect(voiceFor(both, "F")).toEqual({ voice: both[0], pitch: 1 });
  expect(voiceFor(both)).toEqual({ voice: both[0], pitch: 1 });
  const one = [voice("fr-CA", "Amélie")];
  expect(voiceFor(one, "F").pitch).toBeGreaterThan(voiceFor(one, "M").pitch);
});

test("long texts are read sentence by sentence, with nothing lost", () => {
  const text = "Bonjour ! Le bureau ouvre à 9 h. Il ferme à midi…\nÀ bientôt";
  expect(sentencesOf(text)).toEqual(["Bonjour !", "Le bureau ouvre à 9 h.", "Il ferme à midi…", "À bientôt"]);
  expect(sentencesOf("Voici M. Diallo.")).toEqual(["Voici M. Diallo."]);
});

test("it reads every line in French and says when it has ended", async () => {
  const synth = device();
  const done = speakerOn(synth).speak([{ text: "Bonjour. Ça va ?", voice: "F" }, { text: "Oui.", voice: "M" }], 0.8);
  expect(synth.spoken.map(({ text, lang, rate }) => [text, lang, rate])).toEqual([
    ["Bonjour.", "fr-CA", 0.8], ["Ça va ?", "fr-CA", 0.8], ["Oui.", "fr-CA", 0.8],
  ]);
  synth.start();
  for (let i = 0; i < 3; i++) synth.end();
  await expect(done).resolves.toBe("ended");
});

test("stopping it, or reading something else, ends the first without calling it a failure", async () => {
  const synth = device();
  const speaker = speakerOn(synth);
  const first = speaker.speak([{ text: "Un." }]);
  synth.start();
  const second = speaker.speak([{ text: "Deux." }]);
  await expect(first).resolves.toBe("stopped");
  synth.start();
  speaker.stop();
  await expect(second).resolves.toBe("stopped");
});

test("it fails when the device reports an error, never starts, or has no French voice", async () => {
  const broken = device();
  const first = speakerOn(broken).speak([{ text: "Un." }]);
  broken.fail();
  await expect(first).resolves.toBe("failed");

  const silent = speakerOn(device()).speak([{ text: "Un." }]);
  await vi.advanceTimersByTimeAsync(6_000);
  await expect(silent).resolves.toBe("failed");

  const english = device([voice("en-CA")]);
  const none = speakerOn(english).speak([{ text: "Un." }]);
  await vi.advanceTimersByTimeAsync(2_000);
  await expect(none).resolves.toBe("failed");
  expect(english.spoken).toEqual([]);
});

test("pressed before the device has listed its voices, it waits for them", async () => {
  const slow = device([]);
  const done = speakerOn(slow).speak([{ text: "Un." }]);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(slow.spoken).toEqual([]);
  slow.list([voice("en-CA"), voice("fr-FR")]);
  await vi.advanceTimersByTimeAsync(0);
  expect(slow.spoken.map(({ lang }) => lang)).toEqual(["fr-FR"]);
  slow.start();
  slow.end();
  await expect(done).resolves.toBe("ended");
});

test("while it waits for voices it can be stopped, and it gives up when none come", async () => {
  const slow = device([]);
  const speaker = speakerOn(slow);
  const first = speaker.speak([{ text: "Un." }]);
  speaker.stop();
  await expect(first).resolves.toBe("stopped");
  const second = speaker.speak([{ text: "Un." }]);
  await vi.advanceTimersByTimeAsync(2_500);
  await expect(second).resolves.toBe("failed");
  slow.list([voice("fr-FR")]);
  await vi.advanceTimersByTimeAsync(0);
  expect(slow.spoken).toEqual([]);
});

test("a device that lists its other voices first is given time for the French ones", async () => {
  const slow = device([voice("en-CA")]);
  const speaker = speakerOn(slow);
  const stop = speaker.onVoices(() => {});
  expect(speaker.voiceStatus()).toBe("unknown");
  const done = speaker.speak([{ text: "Un." }]);
  await vi.advanceTimersByTimeAsync(1_500);
  slow.list([voice("en-CA"), voice("fr-FR")]);
  expect(speaker.voiceStatus()).toBe("yes");
  slow.start();
  slow.end();
  await expect(done).resolves.toBe("ended");
  stop();
});

test("while a press waits for the voices, the page isn't told that there are none", async () => {
  const slow = device([]);
  const speaker = speakerOn(slow);
  const told: string[] = [];
  const stop = speaker.onVoices(() => void told.push(speaker.voiceStatus()));
  await vi.advanceTimersByTimeAsync(1_500);
  const press = speaker.speak([{ text: "Un." }]);
  // The page has waited 2 seconds by now, but the press has not.
  await vi.advanceTimersByTimeAsync(1_000);
  expect(speaker.voiceStatus()).toBe("unknown");
  expect(told).not.toContain("no");
  await vi.advanceTimersByTimeAsync(1_000);
  await expect(press).resolves.toBe("failed");
  expect(speaker.voiceStatus()).toBe("no");
  expect(told.at(-1)).toBe("no");
  // A voice that comes later is still welcome.
  slow.list([voice("fr-CA")]);
  expect(told.at(-1)).toBe("yes");
  stop();
});

test("a device that can't read aloud has no voice from the start", () => {
  expect(createSpeaker(() => undefined).voiceStatus()).toBe("no");
});
