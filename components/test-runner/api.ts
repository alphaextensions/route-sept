import type { AnswerInput, AttemptResult, AttemptView } from "@/lib/attempts/types";

/** `missing`: no such attempt for the account that is signed in now. */
export type FailureReason = "unreachable" | "signed-out" | "missing" | "finished";

export class ApiError extends Error {
  constructor(readonly reason: FailureReason) {
    super(reason);
  }
}

const reasons: Record<string, FailureReason> = {
  SIGNED_OUT: "signed-out",
  NOT_FOUND: "missing",
  ALREADY_FINISHED: "finished",
};
const TIMEOUT_MS = 15_000;

/** Anything that isn't clearly from our API (no connection, a Wi-Fi login page) is "unreachable". */
async function request(method: string, path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  let response: Response;
  let json: Record<string, unknown>;
  try {
    response = await fetch(`/api/attempts${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Lets a save finish when the learner closes the page right after answering.
      keepalive: method === "PUT",
    });
    json = response.status === 204 ? {} : await response.json();
  } catch {
    throw new ApiError("unreachable");
  }
  if (!response.ok) throw new ApiError(reasons[String(json?.error)] ?? "unreachable");
  return { status: response.status, json };
}

async function requestAttempt<T extends AttemptView | AttemptResult>(statuses: T["status"][], ...args: Parameters<typeof request>) {
  const { json } = await request(...args);
  if (!statuses.some((status) => status === json?.status)) throw new ApiError("unreachable");
  return json as T;
}

export const attemptApi = {
  start: (id: string) => requestAttempt<AttemptView>(["running"], "POST", "", { id, paper: "L", setKind: "short" }),
  load: (id: string) => requestAttempt<AttemptView | AttemptResult>(["running", "finished"], "GET", `/${id}`),
  async save(id: string, answers: AnswerInput[], currentIndex: number): Promise<void> {
    const { status } = await request("PUT", `/${id}/answers`, { answers, currentIndex });
    if (status !== 204) throw new ApiError("unreachable");
  },
  /** Returns the transcript when the recording failed. */
  async heard(id: string, itemId: string, failed: boolean): Promise<string | undefined> {
    const { json } = await request("POST", `/${id}/heard`, { itemId, failed });
    if (failed && typeof json?.script !== "string") throw new ApiError("unreachable");
    return json.script as string | undefined;
  },
  finish: (id: string, answers: AnswerInput[]) => requestAttempt<AttemptResult>(["finished"], "POST", `/${id}/finish`, { answers }),
};
export type AttemptApi = typeof attemptApi;
