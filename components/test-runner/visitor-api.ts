import type { AnswerInput, AttemptResult, AttemptView } from "@/lib/attempts/types";
import { ApiError, createRequest, type AttemptApi } from "./api";
import type { KeyValue } from "./learner-storage";
import { timing } from "./server-clock";

/**
 * The short listening test for a visitor without an account. Our server deals the questions and marks the
 * answers, and keeps neither: until the end the answers are only in this page's memory.
 */
export function createVisitorApi(onResult: (result: AttemptResult) => void): AttemptApi {
  const request = createRequest(null);
  const send = (body: object) => request("POST", "/api/visitor-test", body);
  const answers = new Map<string, AnswerInput>();
  function keep(more: AnswerInput[]) {
    for (const answer of more) if (answer.rev > (answers.get(answer.itemId)?.rev ?? 0)) answers.set(answer.itemId, answer);
  }

  async function deal(id: string) {
    const { json, sentAt, receivedAt } = await send({ do: "start", id });
    if (json.status !== "running") throw new ApiError("unreachable");
    const attempt = json as unknown as AttemptView;
    return { attempt, time: timing(attempt.serverNow, sentAt, receivedAt) };
  }
  return {
    start: deal,
    /** The same questions in the same order. Only its time is used: the deadline is that of the start. */
    load: deal,
    save: async (_, more) => keep(more),
    async heard(_, itemId, failed) {
      if (!failed) return undefined;
      const { json } = await send({ do: "script", itemId });
      if (typeof json.script !== "string") throw new ApiError("unreachable");
      return json.script;
    },
    async finish(id, more, readAsText) {
      keep(more);
      const given = [...answers.values()].map(({ itemId, position }) => ({ itemId, position }));
      const { json } = await send({ do: "finish", id, answers: given, readAsText });
      if (json.status !== "finished") throw new ApiError("unreachable");
      const result = json as unknown as AttemptResult;
      onResult(result);
      return result;
    },
  };
}

/** Lasts as long as the page is open. */
export function pageStorage(): KeyValue {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}
