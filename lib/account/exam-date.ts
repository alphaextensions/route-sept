import { z } from "zod";
import { addDays } from "@/lib/course/review";

/** Nobody plans further ahead, so a later year is a slip of the finger. */
const DAYS_AHEAD = 3 * 366;

/** Why this can't be the learner's next exam date, in words for them. Both as YYYY-MM-DD, `today` in their calendar. */
export function examDateError(testDate: string, today: string): string | undefined {
  if (!z.iso.date().safeParse(testDate).success || testDate > addDays(today, DAYS_AHEAD)) {
    return "This doesn’t look like an exam date. Check the day, the month and the year.";
  }
  if (testDate < today) return "This day has already passed. Choose your next exam date, or leave it empty.";
}
