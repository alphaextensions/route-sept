import { measureSpeech, type Speech } from "@/lib/exam/speech";

/** `url`: where the recording can be played from, on this page only. Empty when nothing was recorded. */
export type Take = { url: string; speech: Speech | null };
const nothing: Take = { url: "", speech: null };

/** Whether this browser can record at all. Not on plain http, where it offers no microphone. */
export const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/** Null: can't be measured. */
async function measure(recording: Blob): Promise<Speech | null> {
  try {
    const context = new AudioContext();
    try {
      const sound = await context.decodeAudioData(await recording.arrayBuffer());
      const samples = new Float32Array(sound.length);
      for (let channel = 0; channel < sound.numberOfChannels; channel++) {
        sound.getChannelData(channel).forEach((sample, i) => (samples[i] += sample / sound.numberOfChannels));
      }
      return measureSpeech(samples, sound.sampleRate);
    } finally {
      void context.close();
    }
  } catch {
    return null;
  }
}

/**
 * Makes one recording, which stays in this page's memory: only what is measured may leave the device.
 * `onStop` runs whenever the recording has stopped: by `stop`, at the limit, or because the microphone went away.
 */
export function createRecorder(maxSeconds: number, onStop?: () => void) {
  let released = false;
  let stream: MediaStream | undefined;
  let media: MediaRecorder | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;
  let take = Promise.resolve(nothing);
  let url = "";

  function stopMedia() {
    if (media?.state === "recording") media.stop();
  }
  function microphoneOff() {
    clearTimeout(limit);
    stream?.getTracks().forEach((track) => track.stop());
  }
  async function takeFrom(recording: Blob): Promise<Take> {
    if (released || !recording.size) return nothing;
    const speech = await measure(recording);
    if (released) return nothing;
    url = URL.createObjectURL(recording);
    return { url, speech: speech && { ...speech, seconds: Math.min(speech.seconds, maxSeconds) } };
  }

  return {
    /** Asks for the microphone. Whatever is in the way, the learner can still answer aloud. */
    async start(): Promise<"recording" | "no-microphone"> {
      if (!canRecord()) return "no-microphone";
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (released) {
          microphoneOff();
          return "no-microphone";
        }
        // Without a type, each browser uses one that it supports itself.
        const recorder = new MediaRecorder(stream);
        const chunks: Blob[] = [];
        recorder.addEventListener("dataavailable", ({ data }) => chunks.push(data));
        const stopped = new Promise<void>((resolve) => recorder.addEventListener("stop", () => resolve(), { once: true }));
        recorder.start();
        media = recorder;
        limit = setTimeout(stopMedia, maxSeconds * 1000);
        take = stopped.then(() => {
          microphoneOff();
          if (!released) onStop?.();
          return takeFrom(new Blob(chunks, { type: recorder.mimeType }));
        });
        return "recording";
      } catch {
        microphoneOff();
        return "no-microphone";
      }
    },
    /** The recording and its numbers. Can be called again, also after it stopped by itself. */
    stop(): Promise<Take> {
      stopMedia();
      return take;
    },
    /** Switches the microphone off, also while permission is still being asked, and forgets the recording. */
    release(): void {
      released = true;
      stopMedia();
      microphoneOff();
      if (url) URL.revokeObjectURL(url);
      url = "";
    },
  };
}
export type Recorder = ReturnType<typeof createRecorder>;
