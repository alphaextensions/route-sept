import { expect, test } from "vitest";
import { learnerStorage } from "./learner-storage";
import { memoryStorage } from "./test-storage";

test("one learner never sees what another left on the same device", () => {
  const device = memoryStorage();
  learnerStorage("ana", () => device).setItem("attempt", "1");
  expect(learnerStorage("ben", () => device).getItem("attempt")).toBeNull();
  expect(learnerStorage("ana", () => device).getItem("attempt")).toBe("1");
});

test("without device storage, values last while the page is open", () => {
  const blocked = () => {
    throw new Error("SecurityError");
  };
  const storage = learnerStorage("cleo", blocked);
  storage.setItem("attempt", "1");
  expect(learnerStorage("cleo", blocked).getItem("attempt")).toBe("1");
  storage.removeItem("attempt");
  expect(storage.getItem("attempt")).toBeNull();
});

test("when the device storage is full, the newer value wins over the one stored before", () => {
  const device = memoryStorage();
  const storage = learnerStorage("dan", () => device);
  storage.setItem("answers", "old");
  const { setItem } = device;
  device.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  storage.setItem("answers", "new");
  expect(storage.getItem("answers")).toBe("new");
  device.setItem = setItem;
  storage.setItem("answers", "newest");
  expect([storage.getItem("answers"), device.getItem("route-sept:dan:answers")]).toEqual(["newest", "newest"]);
});

test("the keys are only this learner's, also those that the device refused to store", () => {
  const device = memoryStorage();
  learnerStorage("eve", () => device).setItem("draft:1", "x");
  learnerStorage("eve2", () => device).setItem("draft:2", "x");
  const storage = learnerStorage("eve", () => device);
  device.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  storage.setItem("draft:1", "y");
  storage.setItem("draft:3", "x");
  learnerStorage("eve2", () => device).setItem("draft:4", "x");
  expect(storage.keys().toSorted()).toEqual(["draft:1", "draft:3"]);
});
