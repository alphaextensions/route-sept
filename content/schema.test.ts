import { describe, expect, test } from "vitest";
import { examContent } from "./schema";
import raw from "./tcf-canada.json";

function duplicate(paper: "listening" | "reading", id: string) {
  const copy = structuredClone(raw);
  copy[paper][1].id = id;
  return examContent.safeParse(copy);
}

describe("question ids", () => {
  test("the content file passes", () => {
    expect(examContent.safeParse(raw).success).toBe(true);
  });

  test.each([
    ["listening", raw.listening[0].id],
    ["reading", raw.reading[0].id],
    ["reading", raw.listening[0].id],
  ] as const)("fails when a %s question reuses %s", (paper, id) => {
    const result = duplicate(paper, id);
    expect(result.success).toBe(false);
    expect(result.error?.issues).toMatchObject([{ path: [paper, 1, "id"], message: `Duplicate question id "${id}"` }]);
  });
});
