import { LEARNER_HEADER } from "@/lib/attempts/learner-header";
import type { AnswerInput, AttemptResult, AttemptView } from "@/lib/attempts/types";
import type { Paper, SetKind } from "@/lib/exam/types";
import { timing, type ServerTime } from "./server-clock";

export type FailureReason =
  | "unreachable"
  /** A fault on our side, which may pass. */
  | "server"
  /** Our server refuses this request, and would again. */
  | "rejected"
  | "signed-out"
  /** Someone else is signed in than when the page was made. */
  | "other-account"
  /** No such attempt for this learner. */
  | "missing"
  /** A lesson that needs premium. */
  | "locked"
  /** No more today. Only the start of a test and a problem report are refused for this. */
  | "too-many"
  | "finished";

export class ApiError extends Error {
  constructor(readonly reason: FailureReason) {
    super(reason);
  }
}

const reasons: Record<string, FailureReason> = {
  SIGNED_OUT: "signed-out",
  OTHER_ACCOUNT: "other-account",
  NOT_FOUND: "missing",
  LOCKED: "locked",
  ALREADY_FINISHED: "finished",
  INVALID: "rejected",
  TOO_MANY_TESTS: "too-many",
  TOO_MANY_REPORTS: "too-many",
};
const TIMEOUT_MS = 15_000;

/**
 * Calls to our API for one learner: the server refuses them when another one is signed in by now.
 * Null is a visitor without an account. An answer that isn't clearly from our server (a Wi-Fi login page) counts as no connection.
 */
export function createRequest(userId: string | null) {
  return async function request(method: string, path: string, body?: unknown) {
    const sentAt = performance.now();
    let response: Response;
    let json: Record<string, unknown> | null;
    try {
      response = await fetch(path, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: userId === null ? {} : { [LEARNER_HEADER]: userId },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // Lets a save finish when the learner closes the page right after answering.
        keepalive: method === "PUT",
      });
      json = response.status === 204 || response.status >= 500 ? {} : await response.json();
    } catch {
      throw new ApiError("unreachable");
    }
    if (response.status >= 500) throw new ApiError("server");
    if (!response.ok) throw new ApiError(reasons[String(json?.error)] ?? "unreachable");
    return { status: response.status, json: json ?? {}, sentAt, receivedAt: performance.now() };
  };
}

export function createAttemptApi(userId: string) {
  const request = createRequest(userId);

  async function requestRunning(...args: Parameters<typeof request>): Promise<{ attempt: AttemptView; time: ServerTime }> {
    const { json, sentAt, receivedAt } = await request(...args);
    if (json.status === "finished") throw new ApiError("finished");
    if (json.status !== "running") throw new ApiError("unreachable");
    const attempt = json as unknown as AttemptView;
    return { attempt, time: timing(attempt.serverNow, sentAt, receivedAt) };
  }

  return {
    start: (id: string, test: { paper: Paper; setKind: SetKind } = { paper: "L", setKind: "short" }) =>
      requestRunning("POST", "/api/attempts", { id, ...test }),
    /** The running attempt; a finished one is an error, like for every other call. */
    load: (id: string) => requestRunning("GET", `/api/attempts/${id}`),
    async save(id: string, answers: AnswerInput[], currentIndex: number): Promise<void> {
      const { status } = await request("PUT", `/api/attempts/${id}/answers`, { answers, currentIndex });
      if (status !== 204) throw new ApiError("unreachable");
    },
    /** Returns the transcript when the recording failed. */
    async heard(id: string, itemId: string, failed: boolean): Promise<string | undefined> {
      const { json } = await request("POST", `/api/attempts/${id}/heard`, { itemId, failed });
      if (failed && typeof json.script !== "string") throw new ApiError("unreachable");
      return json.script as string | undefined;
    },
    /** `readAsText`: the questions whose recording failed. */
    async finish(id: string, answers: AnswerInput[], readAsText: string[]): Promise<AttemptResult> {
      const { json } = await request("POST", `/api/attempts/${id}/finish`, { answers, readAsText });
      if (json.status !== "finished") throw new ApiError("unreachable");
      return json as unknown as AttemptResult;
    },
  };
}
export type AttemptApi = ReturnType<typeof createAttemptApi>;
