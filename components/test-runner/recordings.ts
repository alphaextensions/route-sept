import type { AttemptQuestion } from "@/lib/attempts/types";
import { createRetrier } from "./retrier";

const TIMEOUT_MS = 60_000;

/** Downloads the recordings one after another ahead of time, so that a lost connection doesn't stop the test. */
export function createRecordings(questions: AttemptQuestion[]) {
  const urls = new Map<string, string>();
  const skipped = new Set(questions.filter(({ heard }) => heard).map(({ id }) => id));
  let download: AbortController | undefined;

  async function fetchBlob(address: string): Promise<Blob> {
    const controller = (download = new AbortController());
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(address, { signal: controller.signal });
      const blob = await response.blob();
      if (!response.ok || !blob.type.startsWith("audio/")) throw new Error("Not a recording");
      return blob;
    } finally {
      clearTimeout(timer);
    }
  }
  const downloads = createRetrier(async () => {
    try {
      for (const { id, audio } of questions) {
        if (!skipped.has(id) && !urls.has(id)) urls.set(id, URL.createObjectURL(await fetchBlob(audio)));
      }
      return true;
    } catch {
      return false;
    }
  });

  return {
    start() {
      downloads.start();
      downloads.run();
    },
    stop() {
      downloads.stop();
      download?.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    },
    /** The address to play from. A recording that isn't here yet is played as it arrives. */
    addressOf({ id, audio }: AttemptQuestion): string {
      const url = urls.get(id);
      if (!url) {
        // Leave the connection to the player.
        skipped.add(id);
        download?.abort();
      }
      return url ?? audio;
    },
  };
}
