import type { Part } from "@/lib/checks/types";

/** In the order of the test. */
export const partNames: Record<Part, string> = {
  listening: "Listening",
  reading: "Reading",
  writing: "Writing",
  speaking: "Speaking",
};
export const isPart = (value: string): value is Part => Object.hasOwn(partNames, value);
export const partPath = (part: Part) => `/start/${part}`;
