import { formatDay } from "@/lib/format-date";
import { roundMinutes, USUAL_DAILY_MINUTES, type Plan } from "./plan";

/**
 * How the lessons left fit before the exam, in plain words. It speaks of lessons and time only, never of a result.
 * `testDate` as YYYY-MM-DD. `dailyMinutes`: what the learner planned, if they did.
 */
export function paceText(
  { pace, daysLeft, lessonsLeft: left, lockedLeft, perWeek, minutesADay, mockMinutes }: Plan, testDate: string | null, dailyMinutes: number | null,
): string {
  if (testDate === null) return "Add your exam date, and this page tells you how many lessons a week to plan.";
  if (pace === "past" || daysLeft === null) {
    return `Your exam date, ${formatDay(testDate, "UTC")}, has passed. If you plan to take the exam again, set the new date and the plan follows.`;
  }
  if (daysLeft === 0) return "Your exam is today. Good luck!";
  const exam = `Your exam is ${daysLeft === 1 ? "tomorrow" : `in ${daysLeft} days`}.`;
  if (!left) return lockedLeft ? exam : `${exam} You have finished every lesson: ${mockMinutes ? "take the mock exams that are left, and " : ""}keep your phrases fresh until then.`;

  const only = lockedLeft ? " This counts only the lessons that are open to you." : "";
  if (daysLeft < 7) {
    return `${exam} ${left === 1 ? "One lesson is" : `${left} lessons are`} left. Do what you have time for, and rest before the day.${only}`;
  }
  if (left === 1 && pace !== "tight") return `${exam} There is one lesson left, so you have time to spare.${only}`;
  const week = perWeek!;
  if (pace === "ahead") {
    return `${exam} ${week === 1 ? "One lesson a week is" : `${week} lessons a week are`} enough to finish the ${left} that are left, so you have time to spare.${only}`;
  }
  const minutes = roundMinutes(minutesADay!);
  const beside = mockMinutes ? "with your review and the mock exams" : "with your review";
  if (pace === "on-track") {
    return `${exam} ${week} ${week === 1 ? "lesson" : "lessons"} a week, about ${minutes} minutes a day ${beside}, finish the ${left} that are left in time.${only}`;
  }
  const own = dailyMinutes === null ? `this plan counts on ${USUAL_DAILY_MINUTES} until you say how many you have` : `you planned ${dailyMinutes}`;
  return `${exam} Time is short: the ${left === 1 ? "lesson" : `${left} lessons`} left would take about ${minutes} minutes a day ${beside}, and ${own}. You can give it more minutes on the account page, or choose what to leave out.${mockMinutes ? " The mock exams stay in your plan either way." : ""}${only}`;
}
