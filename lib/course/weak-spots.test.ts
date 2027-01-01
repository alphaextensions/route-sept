import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import outline from "@/content/course/course.json";
import { countsOf, drillOf, familyOf, groupNamed, groupsOf, kindOf, markAfter, type Mistake } from "./weak-spots";

const [MONDAY, TUESDAY, WEDNESDAY] = ["2026-03-02", "2026-03-03", "2026-03-04"];
const mistake = (changes: Partial<Mistake> = {}): Mistake => ({
  paper: "x01-reading", step: "q1", place: 0, skill: "reading", third: 0, kind: "messages", at: "2026-03-01T12:00:00Z", mark: null, ...changes,
});
const stepsOf = (mistakes: Mistake[]) => mistakes.map(({ paper, step }) => `${paper} ${step}`);

test("a mistake is in the group of its third and in that of its kind, by skill", () => {
  const groups = groupsOf([
    mistake(), mistake({ step: "q30", place: 29, third: 2 }),
    mistake({ paper: "x01-listening", skill: "listening", third: 1, kind: "several" }),
  ], MONDAY);
  expect(groups.map(({ id, ready }) => [id, ready])).toEqual([
    ["listening-third-2", 1], ["listening-several", 1], ["reading-third-1", 1], ["reading-third-3", 1], ["reading-messages", 2],
  ]);
  expect(groups.at(-1)).toMatchObject({ by: "kind", name: "Messages and letters", later: 0 });
  expect(groupsOf([], MONDAY)).toEqual([]);
});

test("a drill has up to ten questions of its group, the oldest mistakes first, then as in the paper", () => {
  const many = Array.from({ length: 12 }, (_, i) => mistake({ step: `q${i + 1}`, place: i }));
  const older = mistake({ paper: "x03-reading", step: "q9", place: 8, at: "2026-02-01T12:00:00Z" });
  const other = mistake({ step: "q20", place: 19, third: 1, kind: "articles", at: "2026-01-01T12:00:00Z" });
  const drill = drillOf([...many.toReversed(), other, older], "reading-messages", MONDAY);
  expect(stepsOf(drill)).toEqual(["x03-reading q9", ...Array.from({ length: 9 }, (_, i) => `x01-reading q${i + 1}`)]);
  expect(stepsOf(drillOf([...many, other], "reading-third-2", MONDAY))).toEqual(["x01-reading q20"]);
  expect(drillOf(many, "listening-third-1", MONDAY)).toEqual([]);
  expect(drillOf(many, "nothing", MONDAY)).toEqual([]);
});

test("times with and without a zone of their own are in order too", () => {
  const first = mistake({ step: "q5", at: "2026-03-01T12:00:00.5+00:00" });
  const second = mistake({ step: "q1", at: "2026-03-01T12:00:00.600Z" });
  expect(stepsOf(drillOf([second, first], "reading-third-1", MONDAY))).toEqual(["x01-reading q5", "x01-reading q1"]);
});

test("right on two different days, a mistake leaves the list", () => {
  const first = markAfter(null, true, MONDAY);
  expect(first).toEqual({ day: MONDAY, right: 1 });
  // Again on the same day counts for nothing: the page has just shown the answer.
  expect(markAfter(first, true, MONDAY)).toBe(first);
  const waiting = [mistake({ mark: first })];
  expect(drillOf(waiting, "reading-messages", MONDAY)).toEqual([]);
  expect(groupsOf(waiting, MONDAY)[0]).toMatchObject({ ready: 0, later: 1 });
  expect(drillOf(waiting, "reading-messages", TUESDAY)).toHaveLength(1);
  const cleared = [mistake({ mark: markAfter(first, true, TUESDAY) })];
  expect(groupsOf(cleared, WEDNESDAY)).toEqual([]);
  expect(drillOf(cleared, "reading-messages", WEDNESDAY)).toEqual([]);
  expect(countsOf([...waiting, ...cleared, mistake()], MONDAY)).toEqual({ left: 2, ready: 1, cleared: 1 });
});

test("a wrong answer starts the count again, and a right one later that day doesn't make up for it", () => {
  const wrong = markAfter({ day: MONDAY, right: 1 }, false, TUESDAY);
  expect(wrong).toEqual({ day: TUESDAY, right: 0 });
  expect(markAfter(wrong, true, TUESDAY)).toEqual(wrong);
  expect(markAfter(wrong, true, WEDNESDAY)).toEqual({ day: WEDNESDAY, right: 1 });
});

test("the voices of a recording say its kind", () => {
  expect(kindOf({ type: "listen", script: [{ voice: "F" }, { voice: "F" }] })).toBe("one");
  expect(kindOf({ type: "listen", script: [{ voice: "F" }, { voice: "M" }] })).toBe("several");
});

test.each([
  ["Sign", "practical"], ["Classified ad", "practical"], ["Registration form", "practical"], ["Price list", "practical"], ["Recipe", "practical"],
  ["Flyer", "practical"], ["Poster", "practical"], ["Pay slip", "practical"], ["Workplace procedure", "practical"], ["Programme information", "practical"],
  ["Online post", "messages"], ["Letter of complaint", "messages"], ["Press release", "official"], ["Inspection report", "official"],
  ["Text message", "messages"], ["Email from a bookshop", "messages"], ["Formal letter", "messages"], ["Note to neighbours", "messages"],
  ["Personal account", "stories"], ["Travel story", "stories"], ["Novel extract", "stories"],
  ["Letter to the editor", "opinions"], ["Letter to a newspaper", "opinions"], ["Opinion column", "opinions"], ["Essay extract", "opinions"],
  ["Audit report", "official"], ["Research abstract", "official"], ["Official decision", "official"],
  ["News report", "articles"], ["Article", "articles"], ["Book review", "articles"], ["Something new", "articles"],
])("%s is with %s", (kind, id) => expect(kindOf({ type: "read", kind })).toBe(id));

test("every kind of document in the reading papers of all the mock exams has its group", () => {
  const folder = new URL("../../content/course/lessons/", import.meta.url);
  const papers = readdirSync(folder).filter((name) => /^x\d+-reading\.json$/.test(name));
  expect(papers).toHaveLength(outline.mocks.length);
  const kinds = papers.flatMap((name) => (JSON.parse(readFileSync(new URL(name, folder), "utf8")) as { steps: { kind: string }[] }).steps.map(({ kind }) => kind));
  expect([...new Set(kinds)].filter((kind) => !familyOf(kind))).toEqual([]);
  expect(familyOf("Something new")).toBeNull();
});

test("an address names a group, or nothing", () => {
  const groups = groupsOf([mistake(), mistake({ skill: "listening", kind: "one", third: 2 })], MONDAY);
  for (const { id, skill, by, name } of groups) expect(groupNamed(id)).toEqual({ skill, by, name });
  for (const id of ["", "reading", "reading-", "reading-third-4", "reading-toString", "writing-messages", "__proto__"]) expect(groupNamed(id)).toBeNull();
});
