import type { Module } from "@/lib/course/content";

export type CourseSkill = Module["skill"];

/** What a module works on, in the learner's words. */
export const skillNames: Record<CourseSkill, string> = {
  exam: "The exam",
  grammar: "Grammar",
  listening: "Listening",
  reading: "Reading",
  writing: "Writing",
  speaking: "Speaking",
};
