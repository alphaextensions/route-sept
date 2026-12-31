/** Reads French aloud with the device's own voice. */

export type Line = { text: string; voice?: "F" | "M" };
/** "failed": the device has no French voice, or it didn't work. */
export type Outcome = "ended" | "stopped" | "failed";

const START_MS = 5_000;
/** How long a device may take to list its voices. */
const VOICES_MS = 2_000;

/** Android writes fr_CA. */
const languageOf = ({ lang }: SpeechSynthesisVoice) => lang.replace("_", "-").toLowerCase();
const rank = (voice: SpeechSynthesisVoice) => ["fr-ca", "fr-fr"].indexOf(languageOf(voice)) + 1 || 3;

/** The French voices, best first: Canada, France, then the others. */
export const frenchVoices = (voices: SpeechSynthesisVoice[]) =>
  voices.filter((voice) => /^fr(-|$)/.test(languageOf(voice))).sort((a, b) => rank(a) - rank(b));

// Devices don't say whether a voice is a man's or a woman's. These are the names that common systems use.
const names = {
  F: /am[ée]lie|audrey|aur[ée]lie|marie|chantal|virginie|c[ée]line|julie|hortense|denise|sylvie|caroline|nathalie|google/i,
  M: /thomas|nicolas|daniel|paul|claude|henri|jacques|antoine|jean|r[ée]mi/i,
};
/** With no voice of that kind, the best one speaks lower for a man and higher for a woman. */
export function voiceFor(voices: SpeechSynthesisVoice[], kind?: "F" | "M"): { voice: SpeechSynthesisVoice; pitch: number } {
  const named = kind && voices.find(({ name }) => names[kind].test(name));
  if (named) return { voice: named, pitch: 1 };
  return { voice: voices[0], pitch: kind === "M" ? 0.75 : kind === "F" ? 1.15 : 1 };
}

/** Some browsers fall silent in the middle of a long text, so it is read in pieces. */
export const sentencesOf = (text: string) =>
  text.split(/(?<=[.!?…])(?<!(?<!\p{L})(?:M|Dr|St)\.)\s+(?=[\p{Lu}«—–-])|\n+/u).map((sentence) => sentence.trim()).filter(Boolean);

/** Runs `then` once the device has listed its voices, or at once when it has. Gives up waiting after a while. Returns a way to stop. */
function whenListed(device: SpeechSynthesis, then: () => void): () => void {
  const listed = () => device.getVoices().length > 0;
  // At once: some phones only speak in answer to a press.
  if (listed()) {
    then();
    return () => {};
  }
  const stop = () => {
    clearTimeout(timer);
    device.removeEventListener("voiceschanged", look);
  };
  const go = () => {
    stop();
    then();
  };
  const look = () => listed() && go();
  const timer = setTimeout(go, VOICES_MS);
  device.addEventListener("voiceschanged", look);
  return stop;
}

/** One thing at a time: reading something new stops what is being read. */
export function createSpeaker(synth: () => SpeechSynthesis | undefined) {
  let finish: ((outcome: Outcome) => void) | null = null;

  function stop() {
    finish?.("stopped");
  }

  function speak(lines: Line[], rate = 1): Promise<Outcome> {
    stop();
    const device = synth();
    if (!device) return Promise.resolve("failed");
    return new Promise((resolve) => {
      let late: ReturnType<typeof setTimeout> | undefined;
      let stopWaiting = () => {};
      const settle = (outcome: Outcome) => {
        if (finish !== settle) return;
        finish = null;
        clearTimeout(late);
        stopWaiting();
        if (outcome !== "ended") device.cancel();
        resolve(outcome);
      };
      finish = settle;
      stopWaiting = whenListed(device, () => {
        const voices = frenchVoices(device.getVoices());
        if (!voices.length) return settle("failed");
        late = setTimeout(() => settle("failed"), START_MS);
        const utterances = lines.flatMap(({ text, voice: kind }) =>
          sentencesOf(text).map((sentence) => {
            const { voice, pitch } = voiceFor(voices, kind);
            return Object.assign(new SpeechSynthesisUtterance(sentence), { voice, lang: voice.lang.replace("_", "-"), pitch, rate });
          }),
        );
        utterances.forEach((utterance, i) => {
          utterance.onstart = () => clearTimeout(late);
          utterance.onerror = () => settle("failed");
          if (i === utterances.length - 1) utterance.onend = () => settle("ended");
          device.speak(utterance);
        });
        // Chrome can stay paused after an earlier page.
        device.resume();
      });
    });
  }
  return { speak, stop };
}

const synth = () => (typeof speechSynthesis === "undefined" ? undefined : speechSynthesis);
export const speaker = createSpeaker(synth);

/** "unknown" while the device is still listing its voices, which some do a moment after the page opens. */
export type VoiceStatus = "unknown" | "yes" | "no";
let waited = false;
export function voiceStatus(): VoiceStatus {
  const voices = synth()?.getVoices() ?? [];
  if (frenchVoices(voices).length) return "yes";
  return waited || voices.length || !synth() ? "no" : "unknown";
}
export function onVoices(listener: () => void) {
  const device = synth();
  device?.addEventListener?.("voiceschanged", listener);
  const timer = setTimeout(() => {
    waited = true;
    listener();
  }, VOICES_MS);
  return () => {
    clearTimeout(timer);
    device?.removeEventListener?.("voiceschanged", listener);
  };
}
