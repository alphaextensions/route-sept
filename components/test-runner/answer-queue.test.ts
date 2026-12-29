import { expect, test, vi } from "vitest";
import type { AnswerInput } from "@/lib/attempts/types";
import { createAnswerQueue } from "./answer-queue";
import { memoryStorage } from "./test-storage";

const answer = (itemId: string, position: 0 | 1 | 2 | 3, rev = 1): AnswerInput => ({
  itemId,
  position,
  answeredAt: "2026-03-01T10:00:00.000Z",
  rev,
});
const accept = () => vi.fn<(answers: AnswerInput[]) => Promise<void>>().mockResolvedValue(undefined);

test("keeps an answer when send fails and resends it on flush", async () => {
  const send = accept().mockRejectedValueOnce(new Error("no connection"));
  const queue = createAnswerQueue("t1", memoryStorage(), send);
  queue.push(answer("l1", 2));
  expect(await queue.flush()).toBe(false);
  expect(queue.pending()).toEqual([answer("l1", 2)]);
  expect(await queue.flush()).toBe(true);
  expect(send.mock.calls).toEqual([[[answer("l1", 2)]], [[answer("l1", 2)]]]);
});

test("keeps only the latest answer per question", () => {
  const queue = createAnswerQueue("t1", memoryStorage(), accept());
  queue.push(answer("l1", 2, 1));
  queue.push(answer("l2", 0, 1));
  queue.push(answer("l1", 3, 2));
  queue.push(answer("l1", 1, 1));
  expect(queue.pending()).toEqual([answer("l1", 3, 2), answer("l2", 0, 1)]);
});

test("survives being recreated from the same storage", async () => {
  const storage = memoryStorage();
  createAnswerQueue("t1", storage, accept()).push(answer("l1", 2));
  const send = accept();
  const again = createAnswerQueue("t1", storage, send);
  expect(again.pending()).toEqual([answer("l1", 2)]);
  expect(await again.flush()).toBe(true);
  expect(send).toHaveBeenCalledWith([answer("l1", 2)]);
  expect(createAnswerQueue("t2", storage, accept()).pending()).toEqual([]);
});

test("clears after a successful send", async () => {
  const send = accept();
  const queue = createAnswerQueue("t1", memoryStorage(), send);
  queue.push(answer("l1", 2));
  expect(await queue.flush()).toBe(true);
  expect(queue.pending()).toEqual([]);
  expect(await queue.flush()).toBe(true);
  expect(send).toHaveBeenCalledOnce();
});

test("an answer changed while the older one is on its way is sent too", async () => {
  let arrive = () => {};
  const send = accept().mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)));
  const queue = createAnswerQueue("t1", memoryStorage(), send);
  queue.push(answer("l1", 2, 1));
  const [first, second] = [queue.flush(), queue.flush()];
  queue.push(answer("l1", 3, 2));
  arrive();
  expect(await Promise.all([first, second])).toEqual([true, true]);
  expect(send.mock.calls).toEqual([[[answer("l1", 2, 1)]], [[answer("l1", 3, 2)]]]);
});

test("remembers the last answer after it was sent, so that the next rev can follow it", async () => {
  const storage = memoryStorage();
  const queue = createAnswerQueue("t1", storage, accept());
  expect(queue.latest("l1")).toBeUndefined();
  queue.push(answer("l1", 2, 4));
  await queue.flush();
  expect(createAnswerQueue("t1", storage, accept()).latest("l1")).toMatchObject({ position: 2, rev: 4 });
});

test("a send that ends after the attempt was removed from the device writes nothing back", async () => {
  let arrive = () => {};
  const storage = memoryStorage();
  const queue = createAnswerQueue("t1", storage, () => new Promise((resolve) => (arrive = resolve)));
  queue.push(answer("l1", 2));
  const sent = queue.flush();
  storage.removeItem("answers:t1");
  arrive();
  await sent;
  expect(storage.getItem("answers:t1")).toBeNull();
});

test("two tabs with the same test don't lose each other's answers", () => {
  const storage = memoryStorage();
  const [one, two] = [createAnswerQueue("t1", storage, accept()), createAnswerQueue("t1", storage, accept())];
  one.push(answer("l1", 2));
  two.push(answer("l2", 0));
  expect(createAnswerQueue("t1", storage, accept()).pending()).toHaveLength(2);
});

test("unreadable storage counts as empty", () => {
  for (const text of ["{", "null", "[1]", '"x"']) {
    const storage = memoryStorage();
    storage.setItem("answers:t1", text);
    expect(createAnswerQueue("t1", storage, accept()).pending()).toEqual([]);
  }
});
