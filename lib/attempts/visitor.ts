import "server-only";
import { createHash } from "node:crypto";
import { deal } from "@/lib/exam/deal";
import { estimateShort } from "@/lib/exam/score";
import { durationSeconds, itemIds } from "@/lib/exam/sets";
import { AttemptError } from "./errors";
import { itemOf, scriptOf, toResult, toView, type Row } from "./service";
import type { AnswerInput, AttemptResult, AttemptView } from "./types";

// The short listening test without an account. Nothing is stored and no database is asked: the order of
// the options follows from the test's id, which the browser makes up and sends again with the answers.

/** Numbers that look random, and are the same for the same id. */
function randomOf(id: string): () => number {
  let drawn = 0;
  return () => createHash("sha256").update(`${id}:${drawn++}`).digest().readUInt32BE() / 2 ** 32;
}

function rowOf(id: string, now: Date): Row {
  const ids = itemIds("L", "short");
  return {
    id,
    paper: "L",
    set_kind: "short",
    item_ids: ids,
    option_order: deal(ids, randomOf(id)),
    heard: [],
    read_as_text: [],
    current_index: 0,
    started_at: now.toISOString(),
    deadline_at: new Date(now.getTime() + durationSeconds("L", "short") * 1000).toISOString(),
    finished_at: null,
    points: null,
    nclc: null,
    responses: [],
  };
}

export const dealVisitorTest = (id: string, now = new Date()): AttemptView => toView(rowOf(id, now), now);

/** Only for the questions of this test: the others belong to accounts. */
export function visitorScript(itemId: string): string {
  const row = rowOf("", new Date());
  if (!row.item_ids.includes(itemId)) throw new AttemptError("INVALID");
  return scriptOf(row, itemId);
}

/** `readAsText`: the questions whose text was asked for, as the page says: nothing here remembers who got a text. */
export function markVisitorTest(
  id: string,
  answers: Pick<AnswerInput, "itemId" | "position">[],
  readAsText: string[] = [],
  now = new Date(),
): AttemptResult {
  const row = rowOf(id, now);
  if ([...answers.map(({ itemId }) => itemId), ...readAsText].some((itemId) => !row.item_ids.includes(itemId))) throw new AttemptError("INVALID");
  const given = new Map(answers.map(({ itemId, position }) => [itemId, position === null ? null : row.option_order[itemId][position]]));
  const responses = [...given].map(([item_id, choice]) => ({ item_id, choice, correct: choice === 0, rev: 1 }));
  const marked = row.item_ids.map((itemId) => ({ level: itemOf(row, itemId).level, correct: given.get(itemId) === 0 }));
  return toResult({ ...row, read_as_text: [...new Set(readAsText)], finished_at: now.toISOString(), nclc: estimateShort(marked), responses });
}
