import "server-only";
import { databaseFault } from "@/lib/attempts/database";
import { AttemptError } from "@/lib/attempts/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { everyRow } from "@/lib/supabase/every-row";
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

export async function countDue(userId: string, today: string): Promise<number> {
  const { count, error } = await createAdminClient()
    .from("review_cards")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId)
    .lte("due", today);
  if (error) throw databaseFault(error);
  return count ?? 0;
}

/** The days on which the learner's cards come back, in order. Past days are cards that are still waiting. */
export async function dueDays(userId: string): Promise<DueDay[]> {
  const cards = await everyRow((from, to) =>
    createAdminClient()
      .from("review_cards")
      .select("due")
      .eq("user_id", userId)
      .order("due")
      .order("card_id")
      .range(from, to)
      .overrideTypes<{ due: string }[], { merge: false }>(),
  );
  const days: DueDay[] = [];
  for (const { due } of cards) {
    const last = days.at(-1);
    if (last?.due === due) last.count++;
    else days.push({ due, count: 1 });
  }
  return days;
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
    .update({ stage, due: addDays(today, days), updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("card_id", cardId)
    // Finds nothing if another device has answered in this moment.
    .eq("due", due)
    .select(COLUMNS)
    .maybeSingle<Card>();
  if (error) throw databaseFault(error);
  return data ?? cardOrThrow(userId, cardId);
}
