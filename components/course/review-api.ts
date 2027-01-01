import { ApiError, createRequest } from "@/components/test-runner/api";
import { localDay } from "./api";
import type { ReviewAnswer } from "./outbox";

/** Sends one answer of the review for this learner. */
export function createReviewApi(userId: string) {
  const request = createRequest(userId);
  async function send(card: string, { remembered, due }: ReviewAnswer, today: string): Promise<void> {
    const { json } = await request("PUT", `/api/review/${card}`, { remembered, due, today });
    // A Wi-Fi login page can answer too.
    if (typeof json.due !== "string") throw new ApiError("unreachable");
  }
  return async (card: string, answer: ReviewAnswer): Promise<void> => {
    try {
      await send(card, answer, answer.day);
    } catch (error) {
      const today = localDay();
      if (!(error instanceof ApiError && error.reason === "rejected") || answer.day === today) throw error;
      // The server takes no day that is further off than a time zone. An answer that has waited longer counts from now.
      await send(card, answer, today);
    }
  };
}
