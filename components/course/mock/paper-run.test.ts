import { expect, test } from "vitest";
import { memoryStorage } from "@/components/test-runner/test-storage";
import { answersOf, createPaperRun } from "./paper-run";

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
  expect(again.getState()).toEqual({ run: 1, endsAt: 61_000, extra: 25, position: 1, choices: { q1: 0 }, played: ["q1"], timeUp: false });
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

test("a new sitting starts empty, and what can't be read is no sitting", () => {
  const { sitting, device } = open();
  sitting.begin(1, 60, null);
  sitting.choose("q1", 1);
  sitting.timeUp();
  sitting.begin(2, 60, null);
  expect(sitting.getState()).toMatchObject({ run: 2, position: 0, choices: {}, timeUp: false });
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
