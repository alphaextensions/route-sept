import { expect, test } from "vitest";
import { memoryStorage } from "@/components/test-runner/test-storage";
import { answersOf, createPaperRun, isResultOf } from "./paper-run";

const open = (device = memoryStorage(), clock = { now: 1_000 }) => {
  const sitting = createPaperRun({ paper: "x01-listening", steps: 39, storage: device, now: () => clock.now });
  sitting.refresh();
  return { sitting, device, clock };
};

test("a sitting outlives a reload: its clock, its place, its choices and what was played", () => {
  const { sitting, device, clock } = open();
  expect(sitting.getState()).toBeNull();
  sitting.begin(1, 60, 25);
  sitting.choose("q1", 2);
  sitting.choose("q1", 0);
  sitting.play("q1");
  sitting.play("q1");
  sitting.goTo(1);
  const again = open(device, clock).sitting;
  expect(again.getState()).toEqual({ run: 1, endsAt: 61_000, extra: 25, position: 1, choices: { q1: 0 }, played: ["q1"], asText: [], ended: false, timeUp: false });
  expect(again.isOver()).toBe(false);
  clock.now = 61_000;
  expect(again.isOver()).toBe(true);
});

test("a recording that failed can be played again, and speaking has no clock for the whole paper", () => {
  const { sitting, clock } = open();
  sitting.begin(2, null, null);
  sitting.play("q3");
  sitting.giveBack("q3");
  expect(sitting.getState()!.played).toEqual([]);
  clock.now = 1e12;
  expect(sitting.isOver()).toBe(false);
});

test("a recording that was read as text is remembered over a reload, also when it was played later", () => {
  const { sitting, device } = open();
  sitting.begin(1, 60, null);
  sitting.showText("q1");
  sitting.showText("q1");
  sitting.goTo(1);
  const again = open(device).sitting;
  expect(again.getState()!.asText).toEqual(["q1"]);
  again.play("q1");
  again.showText("q2");
  expect(again.getState()).toMatchObject({ played: ["q1"], asText: ["q1", "q2"] });
  again.begin(2, 60, null);
  expect(again.getState()!.asText).toEqual([]);
});

test("a sound that failed and then played was not read as text", () => {
  const { sitting } = open();
  sitting.begin(1, 60, null);
  sitting.play("q1");
  sitting.giveBack("q1");
  sitting.play("q1");
  expect(sitting.getState()).toMatchObject({ played: ["q1"], asText: [] });
});

test("a sitting from before texts were noted still opens, as heard", () => {
  const { sitting, device } = open();
  device.setItem("mock:x01-listening", JSON.stringify({ run: 1, endsAt: 9_000, extra: null, position: 3, choices: { q1: 0 }, played: ["q1"], ended: false, timeUp: false }));
  sitting.refresh();
  expect(sitting.getState()).toMatchObject({ position: 3, played: ["q1"], asText: [] });
});

test("a new sitting starts empty, and what can't be read is no sitting", () => {
  const { sitting, device } = open();
  sitting.begin(1, 60, null);
  sitting.choose("q1", 1);
  sitting.end(true);
  expect(sitting.getState()).toMatchObject({ ended: true, timeUp: true });
  sitting.begin(2, 60, null);
  expect(sitting.getState()).toMatchObject({ run: 2, position: 0, choices: {}, ended: false, timeUp: false });
  device.setItem("mock:x01-listening", "{}");
  sitting.refresh();
  expect(sitting.getState()).toBeNull();
  // Nothing under way, so nothing to change.
  sitting.choose("q1", 1);
  expect(sitting.getState()).toBeNull();
});

test("the first option is the right one, and a question without a choice has no answer", () => {
  expect(answersOf([{ id: "q1" }, { id: "q2" }, { id: "q3" }], { q1: 0, q3: 2, gone: 0 })).toEqual({
    q1: { right: true, tries: 1 }, q3: { right: false, tries: 1 },
  });
});

test("a result is of this sitting only when it ended here with those answers", () => {
  const { sitting } = open();
  const steps = [{ id: "q1", type: "read" }, { id: "q2", type: "read" }];
  sitting.begin(1, 60, null);
  sitting.choose("q1", 0);
  const answers = { q1: { right: true, tries: 1 } };
  expect(isResultOf(sitting.getState()!, steps, answers)).toBe(false);
  sitting.end(false);
  expect(isResultOf(sitting.getState()!, steps, answers)).toBe(true);
  expect(isResultOf(sitting.getState()!, steps, { ...answers, q2: { right: false, tries: 1 } })).toBe(false);
  expect(isResultOf(sitting.getState()!, [{ id: "w1", type: "write" }], { w1: { right: true, tries: 1 } })).toBe(true);
});
