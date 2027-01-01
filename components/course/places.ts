/**
 * The modules in the order of the course, which gives them their numbers: an id says nothing about it. The browser can't read
 * course.json, which would bring every title along, so a test compares the two.
 */
export const MODULES = [
  "m01", "m02", "m03", "m04", "m05", "m06", "m07", "m08", "m09", "m10", "m11", "m13", "m14", "m15", "m16", "m17", "m18", "m12",
];

/** The mock exams in the order of the course, which gives them their numbers too: "x04" may be the first one. */
export const MOCKS = ["x04", "x01", "x05", "x03", "x06", "x02", "x07", "x08"];

/** "m02-l1" as the course page numbers it, or "x01-writing". */
export function lessonPlace(id: string): string {
  const [, mock, paper] = /^(x\d+)-(listening|reading|writing|speaking)$/.exec(id) ?? [];
  if (mock) return MOCKS.includes(mock) ? `Mock exam ${MOCKS.indexOf(mock) + 1}, ${paper}` : `A mock exam, ${paper}`;
  const [, module, lesson] = /^(m\d+)-(?:l(\d+)|check)$/.exec(id) ?? [];
  const number = MODULES.indexOf(module) + 1;
  if (!number) return "An earlier lesson";
  return `Module ${number}, ${lesson ? `lesson ${lesson}` : "checkpoint"}`;
}
