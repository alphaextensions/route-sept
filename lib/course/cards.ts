import "server-only";
import { call, databaseFault } from "@/lib/attempts/database";
import { AttemptError } from "@/lib/attempts/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, nextStage, type DueDay } from "./review";

// The admin client skips row level security, so every query names the user.
// `today` is always the learner's own day, as YYYY-MM-DD.

/** A phrase to review. `due` is the day it comes back, YYYY-MM-DD. */
export type Card = { id: string; fr: string; en: string; due: string; stage: number };
const COLUMNS = "id:card_id, fr, en, due, stage";

/** The cards to review today, the longest waiting first. */
export async function dueCards(userId: string, today: string, limit = 20): Promise<Card[]> {
  const { data, error } = await createAdminClient()
    .from("review_cards")
    .select(COLUMNS)
    .eq("user_id", userId)
    .lte("due", today)
    .order("due")
    .order("card_id")
    .limit(limit)
    .overrideTypes<Card[], { merge: false }>();
  if (error) throw databaseFault(error);
  return data;
}

/** The days on which the learner's cards come back, in order. Past days are cards that are still waiting. */
export const dueDays = (userId: string): Promise<DueDay[]> => call("due_days", { p_user: userId });

/** When each phrase was answered that was reviewed since then. The browser counts those of the learner's own day. */
export async function answeredSince(userId: string, since: Date): Promise<string[]> {
  const { data, error } = await createAdminClient()
    .from("review_cards")
    .select("answered_at")
    .eq("user_id", userId)
    .gte("answered_at", since.toISOString())
    .limit(1000)
    .overrideTypes<{ answered_at: string }[], { merge: false }>();
  if (error) throw databaseFault(error);
  return data.map(({ answered_at }) => answered_at);
}

async function cardOrThrow(userId: string, cardId: string): Promise<Card> {
  const { data, error } = await createAdminClient()
    .from("review_cards")
    .select(COLUMNS)
    .eq("user_id", userId)
    .eq("card_id", cardId)
    .maybeSingle<Card>();
  if (error) throw databaseFault(error);
  if (!data) throw new AttemptError("NOT_FOUND");
  return data;
}

/**
 * Moves the card by the schedule and returns it. `due` is the day the card was due when the learner answered. Every answer
 * moves that day, so with another one the card has been answered since, here or on another device, and stays as it is.
 */
export async function answerCard(
  userId: string, cardId: string, { remembered, due, today }: { remembered: boolean; due: string; today: string },
): Promise<Card> {
  const card = await cardOrThrow(userId, cardId);
  if (card.due !== due || due > today) return card;
  const { stage, days } = nextStage(card.stage, remembered);
  const { data, error } = await createAdminClient()
    .from("review_cards")
    .update({ stage, due: addDays(today, days), updated_at: new Date().toISOString(), answered_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("card_id", cardId)
    // Finds nothing if another device has answered in this moment.
    .eq("due", due)
    .select(COLUMNS)
    .maybeSingle<Card>();
  if (error) throw databaseFault(error);
  return data ?? cardOrThrow(userId, cardId);
}
