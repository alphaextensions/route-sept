import { ApiError, createRequest } from "@/components/test-runner/api";
import type { Draft, DraftInput, SpeakingInput } from "@/lib/checks/types";

/** Calls to our API about one learner's initial tests. Listening and reading have their own. */
export function createCheckApi(userId: string) {
  const request = createRequest(userId);

  async function requestDraft(...args: Parameters<typeof request>): Promise<Draft> {
    const { text, rev, writer } = (await request(...args)).json;
    if (typeof text !== "string" || typeof rev !== "number") throw new ApiError("unreachable");
    return { text, rev, writer: typeof writer === "string" ? writer : null };
  }

  return {
    loadDraft: (id: string) => requestDraft("GET", `/api/checks/${id}/draft`),
    /** Returns the draft that the server has now, which may be another device's. */
    saveDraft: (id: string, input: DraftInput) => requestDraft("PUT", `/api/checks/${id}/draft`, input),
    async submitWriting(id: string, body: string): Promise<void> {
      const { status } = await request("POST", `/api/checks/${id}/writing`, { body });
      if (status !== 204) throw new ApiError("unreachable");
    },
    async finishSpeaking(id: string, input: SpeakingInput): Promise<void> {
      const { status } = await request("POST", `/api/checks/${id}/speaking`, input);
      if (status !== 204) throw new ApiError("unreachable");
    },
  };
}
export type CheckApi = ReturnType<typeof createCheckApi>;
