import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

/**
 * Every component with a clock, and the words in it that give the learner their extra time. Null: it has no limit of its own to
 * lengthen, for the reason beside it. A new one has to be added here, with an answer to that question.
 */
const TIMED: Record<string, string | null> = {
  "components/check/SpeakingPart.tsx": "withExtra(SPEAKING_SECONDS.i3, extra)",
  "components/check/WritingPart.tsx": "withExtra(WRITING_MINUTES, extra)",
  "components/course/mock/PaperPlayer.tsx": "withExtra(paper.minutes * 60, extra)",
  "components/course/mock/SpeakingTasks.tsx": "speakingTime(step, extra)",
  "components/course/steps/Speak.tsx": "speakingTime(step, extra)",
  // The server sets the end of a test, with the extra time in it (lib/attempts/service.ts).
  "components/test-runner/RunningTest.tsx": null,
  // These show the time that the ones above give them.
  "components/check/SpeakingQuestion.tsx": null,
  "components/course/ScriptedExaminer.tsx": null,
  "components/test-runner/Clock.tsx": null,
  // It counts up and never stops anyone.
  "components/course/StepClock.tsx": null,
  "components/course/steps/Read.tsx": null,
  "components/course/steps/Write.tsx": null,
};
const CLOCK = /role="timer"|setInterval\(|createInterview\(|<(Clock|StepClock|Countdown|SpeakingQuestion)\b/;

test("every component with a clock is known, and applies the learner's extra time", () => {
  const files = ["app", "components"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".tsx") && !name.includes(".test.")).map((name) => `${folder}/${name}`),
  );
  expect(files.filter((file) => CLOCK.test(readFileSync(file, "utf8"))).sort()).toEqual(Object.keys(TIMED).sort());
  for (const [file, words] of Object.entries(TIMED)) if (words) expect(readFileSync(file, "utf8"), file).toContain(words);
  expect(readFileSync("lib/attempts/service.ts", "utf8")).toContain("withExtra(");
});
