import { ApiError, createRequest } from "@/components/test-runner/api";

/** Calls to our API about one learner's initial tests. Listening and reading have their own. */
export function createCheckApi(userId: string) {
  const request = createRequest(userId);

  async function send(method: string, path: string, body: unknown): Promise<void> {
    const { status } = await request(method, path, body);
    if (status !== 204) throw new ApiError("unreachable");
  }

  return {
    saveDraft: (id: string, body: string) => send("PUT", `/api/checks/${id}/draft`, { body }),
    submitWriting: (id: string, body: string) => send("POST", `/api/checks/${id}/writing`, { body }),
  };
}
export type CheckApi = ReturnType<typeof createCheckApi>;
