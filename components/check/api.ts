import { ApiError, createRequest } from "@/components/test-runner/api";
import type { DraftSaved, SpeakingInput } from "@/lib/checks/types";

/** Calls to our API about one learner's initial tests. Listening and reading have their own. */
export function createCheckApi(userId: string) {
  const request = createRequest(userId);

  return {
    async saveDraft(id: string, body: string, rev: number): Promise<DraftSaved> {
      const { json } = await request("PUT", `/api/checks/${id}/draft`, { body, rev });
      if (typeof json.saved !== "boolean" || typeof json.rev !== "number") throw new ApiError("unreachable");
      return { saved: json.saved, rev: json.rev };
    },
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
