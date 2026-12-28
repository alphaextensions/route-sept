import type { AnswerInput } from "@/lib/attempts/types";
import { readObject, type KeyValue } from "./learner-storage";

/** The newest answer per question. Sent ones stay, because the next answer's `rev` must follow theirs. */
type Stored = Record<string, { answer: AnswerInput; sent: boolean }>;

export const answersKey = (attemptId: string) => `answers:${attemptId}`;

/**
 * Keeps answers on the device until the server has them. `send` must resolve only when it does.
 * Storage is read again each time, so a second tab with the same test adds to it instead of replacing it.
 */
export function createAnswerQueue(attemptId: string, storage: KeyValue, send: (answers: AnswerInput[]) => Promise<void>) {
  const key = answersKey(attemptId);
  const read = () => readObject(storage, key) as Stored;
  const write = (stored: Stored) => storage.setItem(key, JSON.stringify(stored));

  const pending = (): AnswerInput[] => Object.values(read()).flatMap(({ answer, sent }) => (sent ? [] : [answer]));

  function markSent(answers: AnswerInput[]) {
    const stored = read();
    // One may have been changed on the way, or the attempt may be over and gone from the device.
    const unchanged = answers.filter(({ itemId, rev }) => stored[itemId]?.answer.rev === rev);
    if (!unchanged.length) return;
    unchanged.forEach(({ itemId }) => (stored[itemId].sent = true));
    write(stored);
  }

  let sending: Promise<boolean> | null = null;
  async function sendAll(): Promise<boolean> {
    try {
      for (let batch = pending(); batch.length; batch = pending()) {
        await send(batch);
        markSent(batch);
      }
      return true;
    } catch {
      return false;
    } finally {
      sending = null;
    }
  }

  return {
    push(answer: AnswerInput) {
      const stored = read();
      if (answer.rev <= (stored[answer.itemId]?.answer.rev ?? 0)) return;
      write({ ...stored, [answer.itemId]: { answer, sent: false } });
    },
    /** The newest answer given on this device, sent or not. */
    latest: (itemId: string): AnswerInput | undefined => read()[itemId]?.answer,
    pending,
    /** True once nothing is waiting, false when sending failed and the answers were kept. */
    flush: (): Promise<boolean> => (pending().length ? (sending ??= sendAll()) : Promise.resolve(true)),
  };
}
