import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { ReviewDeck } from "@/components/course/ReviewDeck";
import { requireUser } from "@/lib/auth";
import { dueCards, dueDays } from "@/lib/course/cards";
import { alsoOf } from "@/lib/course/content";
import { REVIEW_SESSION } from "@/lib/course/limits";
import { nearDays } from "@/lib/course/review";

export const metadata: Metadata = { title: "Review · Route Sept" };

export default async function ReviewPage() {
  const user = await requireUser();
  const days = nearDays();
  // The longest waiting come first, so these hold the first ones due on any of the days.
  const [cards, all] = await Promise.all([dueCards(user.id, days[2], REVIEW_SESSION), dueDays(user.id)]);
  return <ReviewDeck userId={user.id} load={randomUUID()} cards={cards.map((card) => ({ ...card, also: alsoOf(card.id) }))} dueDays={all} days={days} serverDay={days[1]} />;
}
