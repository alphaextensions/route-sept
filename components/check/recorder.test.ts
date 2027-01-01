import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createRecorder } from "./recorder";

const RATE = 1_000;
/** This many seconds of a voice, with a second of quiet on each side. */
function voice(seconds: number): Float32Array {
  return Float32Array.from({ length: (seconds + 2) * RATE }, (_, i) =>
    i < RATE || i >= (seconds + 1) * RATE ? 0.001 * (i % 2 ? 1 : -1) : 0.5 * (i % 2 ? 1 : -1),
  );
}

const track = () => ({ stop: vi.fn() });
const streamOf = (...tracks: ReturnType<typeof track>[]) => ({ getTracks: () => tracks });

let channels: Float32Array[];
let chunk: Blob;
let microphone: ReturnType<typeof track>;
const getUserMedia = vi.fn();
const decodeAudioData = vi.fn();
const closeContext = vi.fn();
const freed = vi.fn();
let recordings: FakeMediaRecorder[];

class FakeMediaRecorder extends EventTarget {
  state = "inactive";
  mimeType = "audio/mp4";
  constructor(readonly stream: unknown) {
    super();
    recordings.push(this);
  }
  start() {
    this.state = "recording";
  }
  stop() {
    if (this.state === "inactive") throw new Error("Already stopped");
    this.state = "inactive";
    queueMicrotask(() => {
      this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: chunk }));
      this.dispatchEvent(new Event("stop"));
    });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  recordings = [];
  channels = [voice(5)];
  chunk = new Blob(["sound"]);
  microphone = track();
  getUserMedia.mockReset().mockImplementation(async () => streamOf(microphone));
  closeContext.mockReset().mockResolvedValue(undefined);
  freed.mockReset();
  decodeAudioData.mockReset().mockImplementation(async () => ({
    sampleRate: RATE,
    length: channels[0].length,
    numberOfChannels: channels.length,
    getChannelData: (i: number) => channels[i],
  }));
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  vi.stubGlobal("AudioContext", class {
    decodeAudioData = decodeAudioData;
    close = closeContext;
  });
  let made = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${++made}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(freed);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("records, and gives an address to play and what was measured", async () => {
  const recorder = createRecorder(45);
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(await recorder.start()).toBe("recording");
  expect(getUserMedia.mock.calls).toEqual([[{ audio: true }]]);
  expect(microphone.stop).not.toHaveBeenCalled();
  expect(await recorder.stop()).toEqual({ url: "blob:1", speech: { seconds: 5, pauses: 0 } });
  expect(microphone.stop).toHaveBeenCalled();
  expect(closeContext).toHaveBeenCalledOnce();
  expect(vi.mocked(URL.createObjectURL).mock.calls[0][0]).toMatchObject({ type: "audio/mp4", size: 5 });
});

test("stops by itself at the limit, and says so", async () => {
  const onStop = vi.fn();
  const recorder = createRecorder(45, onStop);
  await recorder.start();
  await vi.advanceTimersByTimeAsync(44_900);
  expect(recordings[0].state).toBe("recording");
  expect(onStop).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(100);
  expect(recordings[0].state).toBe("inactive");
  expect(microphone.stop).toHaveBeenCalled();
  expect(onStop).toHaveBeenCalledOnce();
  expect((await recorder.stop()).url).toBe("blob:1");
});

test("a recording that ran a moment over counts no more than the limit", async () => {
  channels = [voice(5)];
  const recorder = createRecorder(4);
  await recorder.start();
  expect((await recorder.stop()).speech).toEqual({ seconds: 4, pauses: 0 });
});

test("more pauses than the server takes are sent as the most it takes", async () => {
  // 32 words, each followed by a pause of 3.2 seconds.
  channels = [Float32Array.from({ length: 32 * 3.4 * RATE }, (_, i) => (i % (3.4 * RATE) < 0.2 * RATE ? 0.5 : 0.001) * (i % 2 ? 1 : -1))];
  const recorder = createRecorder(90);
  await recorder.start();
  expect((await recorder.stop()).speech?.pauses).toBe(30);
});

test("the channels are averaged", async () => {
  // Heard on one side for 5 seconds, and on the other for the 5 seconds after.
  const quiet = new Float32Array(6 * RATE);
  channels = [Float32Array.from([...voice(5), ...quiet]), Float32Array.from([...quiet, ...voice(5)])];
  const recorder = createRecorder(45);
  await recorder.start();
  expect((await recorder.stop()).speech).toEqual({ seconds: 11, pauses: 0 });
});

test.each(["NotAllowedError", "NotFoundError", "NotReadableError"])("no microphone: %s", async (name) => {
  getUserMedia.mockRejectedValue(new DOMException("", name));
  const recorder = createRecorder(45);
  expect(await recorder.start()).toBe("no-microphone");
  expect(await recorder.stop()).toEqual({ url: "", speech: null });
});

test("no microphone: a browser that can't record, or a page on plain http", async () => {
  vi.stubGlobal("MediaRecorder", undefined);
  expect(await createRecorder(45).start()).toBe("no-microphone");
  expect(getUserMedia).not.toHaveBeenCalled();
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  vi.stubGlobal("navigator", {});
  expect(await createRecorder(45).start()).toBe("no-microphone");
});

test("a recorder that won't start leaves no microphone on", async () => {
  vi.spyOn(FakeMediaRecorder.prototype, "start").mockImplementation(() => {
    throw new DOMException("", "NotSupportedError");
  });
  expect(await createRecorder(45).start()).toBe("no-microphone");
  expect(microphone.stop).toHaveBeenCalled();
});

test("sound that can't be decoded can still be played, without numbers", async () => {
  decodeAudioData.mockRejectedValue(new DOMException("", "EncodingError"));
  const recorder = createRecorder(45);
  await recorder.start();
  expect(await recorder.stop()).toEqual({ url: "blob:1", speech: null });
  expect(closeContext).toHaveBeenCalledOnce();
});

test("decoding that never ends is given up after 10 seconds, and the sound can still be played", async () => {
  decodeAudioData.mockReturnValue(new Promise(() => {}));
  const recorder = createRecorder(45);
  await recorder.start();
  const done = vi.fn();
  void recorder.stop().then(done);
  await vi.advanceTimersByTimeAsync(9_000);
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1_500);
  expect(done.mock.calls).toEqual([[{ url: "blob:1", speech: null }]]);
  expect(closeContext).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("an empty recording gives nothing to play and no numbers", async () => {
  chunk = new Blob([]);
  const recorder = createRecorder(45);
  await recorder.start();
  expect(await recorder.stop()).toEqual({ url: "", speech: null });
});

test("a recording that ends by itself, as when the microphone is unplugged, is kept", async () => {
  const onStop = vi.fn();
  const recorder = createRecorder(45, onStop);
  await recorder.start();
  recordings[0].stop();
  await vi.advanceTimersByTimeAsync(0);
  expect(onStop).toHaveBeenCalledOnce();
  expect((await recorder.stop()).speech).toEqual({ seconds: 5, pauses: 0 });
});

test("release while recording stops every track and keeps nothing", async () => {
  const second = track();
  getUserMedia.mockResolvedValue(streamOf(microphone, second));
  const onStop = vi.fn();
  const recorder = createRecorder(45, onStop);
  await recorder.start();
  recorder.release();
  expect(microphone.stop).toHaveBeenCalled();
  expect(second.stop).toHaveBeenCalled();
  expect(await recorder.stop()).toEqual({ url: "", speech: null });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(onStop).not.toHaveBeenCalled();
  expect(decodeAudioData).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test("release frees the address", async () => {
  const recorder = createRecorder(45);
  await recorder.start();
  const { url } = await recorder.stop();
  expect(freed).not.toHaveBeenCalled();
  recorder.release();
  expect(freed.mock.calls).toEqual([[url]]);
});

test("release while permission is being asked stops the microphone as soon as it is given", async () => {
  let allow: (stream: unknown) => void = () => {};
  getUserMedia.mockReturnValue(new Promise((resolve) => (allow = resolve)));
  const recorder = createRecorder(45);
  const started = recorder.start();
  recorder.release();
  allow(streamOf(microphone));
  expect(await started).toBe("no-microphone");
  expect(microphone.stop).toHaveBeenCalled();
  expect(recordings).toEqual([]);
});

test("release while the sound is decoded makes no address", async () => {
  let decoded = () => {};
  decodeAudioData.mockReturnValue(new Promise((_, reject) => (decoded = () => reject(new Error()))));
  const recorder = createRecorder(45);
  await recorder.start();
  const stopped = recorder.stop();
  await vi.waitFor(() => expect(decodeAudioData).toHaveBeenCalled());
  recorder.release();
  decoded();
  expect((await stopped).url).toBe("");
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
