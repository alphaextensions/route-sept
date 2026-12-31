import { formatDay } from "@/lib/format-date";
import { type Plan } from "./plan";

/**
 * How the lessons left fit before the exam, in plain words. It speaks of lessons and time only, never of a result.
 * `testDate` as YYYY-MM-DD. `dailyMinutes`: what the learner planned, if they did.
 */
export function paceText(
  { pace, daysLeft, lessonsLeft: left, lockedLeft, perWeek, minutesADay }: Plan, testDate: string | null, dailyMinutes: number | null,
): string {
  if (testDate === null) return "Add your exam date, and this page tells you how many lessons a week to plan.";
  if (pace === "past" || daysLeft === null) {
    return `Your exam date, ${formatDay(testDate, "UTC")}, has passed. If you plan to take the exam again, set the new date and the plan follows.`;
  }
  if (daysLeft === 0) return "Your exam is today. Good luck!";
  const exam = `Your exam is ${daysLeft === 1 ? "tomorrow" : `in ${daysLeft} days`}.`;
  if (!left) return lockedLeft ? exam : `${exam} You have finished every lesson: keep your phrases fresh until then.`;

  const only = lockedLeft ? " This counts only the lessons that are open to you." : "";
  if (daysLeft < 7) {
    return `${exam} ${left === 1 ? "One lesson is" : `${left} lessons are`} left. Do what you have time for, and rest before the day.${only}`;
  }
  if (left === 1) return `${exam} There is one lesson left, so you have time to spare.${only}`;
  const week = perWeek!;
  if (pace === "ahead") {
    return `${exam} ${week === 1 ? "One lesson a week is" : `${week} lessons a week are`} enough to finish the ${left} that are left, so you have time to spare.${only}`;
  }
  // Up to the next five minutes.
  const minutes = Math.ceil(minutesADay! / 5) * 5;
  const over = dailyMinutes !== null && minutes > dailyMinutes
    ? ` That is more than the ${dailyMinutes} minutes a day you planned: you can change them on the account page.`
    : "";
  if (pace === "on-track") {
    return `${exam} ${week} lessons a week, about ${minutes} minutes a day with your review, finish the ${left} that are left in time.${over}${only}`;
  }
  const time = over ? `, about ${minutes} minutes a day with your review.${over}` : ", which is a lot.";
  return `${exam} Finishing all ${left} lessons left would take ${week} a week${time} You don’t have to finish them all: go in order, and every one you do is practice that counts.${only}`;
}
