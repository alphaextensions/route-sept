import { useState, useSyncExternalStore } from "react";
import type { Draft } from "@/lib/checks/types";
import { stepOfVersion, versionIds } from "@/lib/course/versions";
import { readObject, type LearnerStorage } from "@/components/test-runner/learner-storage";
import { workKey } from "./outbox";

/** `run`: the sitting, of a paper. */
type Place = { lesson: string; step: string; texts: Record<string, Draft>; run?: number };

/** The text under one name. `storage`: null while the device hasn't been read. What is newer counts: this device's or the server's. */
function textOf(id: string, { lesson, texts }: Place, storage: LearnerStorage | null): string {
  const server = texts[id];
  const here = (storage ? readObject(storage, workKey(lesson, id)) : {}) as { text?: string; rev?: number; seen?: { rev: number } };
  if (typeof here.text !== "string" || typeof here.rev !== "number" || !here.seen) return server?.text ?? "";
  const isOld = server && here.rev <= here.seen.rev && server.rev > here.seen.rev;
  return isOld ? server.text : here.text;
}
/** All versions of a text, the first one first and "" where there is none. */
export const versionTexts = (place: Place, storage: LearnerStorage | null): string[] =>
  versionIds(place.step, place.run).map((id) => textOf(id, place, storage));
/** The names of all later versions that hold a text, of whatever sitting. */
export function laterVersions(place: Place, storage: LearnerStorage | null): string[] {
  const prefix = workKey(place.lesson, "");
  const here = (storage?.keys() ?? []).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));
  return [...new Set([...Object.keys(place.texts), ...here])]
    .filter((id) => id !== place.step && stepOfVersion(id) === place.step && textOf(id, place, storage).trim())
    .sort();
}
/** The last version that holds a text; 1 when none does. */
export const latestVersion = (all: string[]) => Math.max(1, all.findLastIndex((text) => text.trim()) + 1);

/** The last version before this one that holds a text; 0 when none does. */
export const latestBefore = (all: string[], version: number) => all.slice(0, version - 1).findLastIndex((text) => text.trim()) + 1;

const onStorage = (changed: () => void) => {
  addEventListener("storage", changed);
  return () => removeEventListener("storage", changed);
};
/** The version to show when the page opens. */
export const useLatestVersion = (place: Place, storage: LearnerStorage) =>
  useSyncExternalStore(onStorage, () => latestVersion(versionTexts(place, storage)), () => latestVersion(versionTexts(place, null)));

/** In one string, which stays the same as long as they do. */
export const useLaterVersions = (place: Place, storage: LearnerStorage) =>
  useSyncExternalStore(onStorage, () => laterVersions(place, storage).join(" "), () => laterVersions(place, null).join(" ")).split(" ").filter(Boolean);

/** The version on the page, and whether the learner writes it or looks at what the checks found. */
export type Shown = { version: number; writing: boolean };

const ticksKey = (lesson: string, id: string) => `ticks:${lesson}:${id}`;
export function readTicks(storage: LearnerStorage, lesson: string, id: string): string[] {
  const { items } = readObject(storage, ticksKey(lesson, id)) as { items?: unknown };
  return Array.isArray(items) ? items.filter((item) => typeof item === "string") : [];
}
export const forgetTicks = (storage: LearnerStorage, lesson: string, id: string) => storage.removeItem(ticksKey(lesson, id));
/** The ticked lines of the checklist for one version, kept on this device. `ready`: the device can be read. */
export function useTicks(storage: LearnerStorage, lesson: string, id: string, ready: boolean) {
  const [changed, setChanged] = useState<string[] | null>(null);
  const ticked = changed ?? (ready ? readTicks(storage, lesson, id) : []);
  function onTick(item: string, on: boolean) {
    const items = [...ticked.filter((other) => other !== item), ...(on ? [item] : [])];
    storage.setItem(ticksKey(lesson, id), JSON.stringify({ items }));
    setChanged(items);
  }
  return [ticked, onTick] as const;
}
