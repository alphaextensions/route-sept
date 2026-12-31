"use client";

import { startTransition, useActionState, useState } from "react";
import { leaveOut, type LeaveOutState } from "@/app/today/actions";
import { withFrench } from "@/components/French";
import { minutesPerDay, roundMinutes, USUAL_DAILY_MINUTES, type Plan } from "@/lib/course/plan";
import { minutesText } from "@/lib/course/time";

/** A module with lessons to do that the learner may put at the end of the plan. */
export type LeftModule = { id: string; number: number; title: string; lessons: number; minutes: number; out: boolean };

/** Which modules to leave out, and what a day takes then, when there is an exam to come. It is there when the time is short, and while a module is out. The mock exams and the last module aren't here, so they stay. */
export function LeaveOut({ learner, modules, plan, dailyMinutes }: { learner: string; modules: LeftModule[]; plan: Plan; dailyMinutes: number | null }) {
  const [out, setOut] = useState(() => new Set(modules.filter((module) => module.out).map(({ id }) => id)));
  const [open, setOpen] = useState(out.size > 0);
  const [state, action, pending] = useActionState<LeaveOutState, FormData>(leaveOut, {});
  /** What the plan would be: as it is now, with what was put back and without what was taken out. */
  const change = (key: "lessons" | "minutes") => modules.reduce((sum, module) => sum + (module.out ? module[key] : 0) - (out.has(module.id) ? module[key] : 0), 0);
  const minutes = plan.minutesADay !== null && roundMinutes(
    minutesPerDay({
      lessonsLeft: plan.lessonsLeft + change("lessons"), lessonMinutes: plan.lessonMinutes + change("minutes"), mockMinutes: plan.mockMinutes,
      days: Math.max(plan.daysLeft ?? 1, 1), dailyMinutes,
    }),
  );
  const own = dailyMinutes ?? USUAL_DAILY_MINUTES;
  return (
    <details className="panel mt-3 w-full px-4 sm:px-5" open={open} onToggle={({ currentTarget }) => setOpen(currentTarget.open)}>
      <summary className="flex min-h-14 cursor-pointer items-center font-bold text-spruce underline underline-offset-4">Choose what to leave out</summary>
      <form
        action={action}
        onSubmit={(event) => {
          // Sent by hand: React would put the boxes back to their first state once an action is done.
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          if (!pending) startTransition(() => action(form));
        }}
        className="grid gap-4 border-t-2 border-line py-4"
      >
        <input type="hidden" name="learner" value={learner} />
        <p>
          What you leave out comes after everything else, and you can still open it on the course page. The mock exams and the last module always stay, and in the last two weeks
          your plan turns to them. If you are unsure, keep one
          module for each part of the exam and leave out grammar that you already know.
        </p>
        <fieldset className="grid">
          <legend className="font-bold">Leave out of my plan</legend>
          {modules.map(({ id, number, title, minutes }) => (
            <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5">
              <input
                type="checkbox"
                name="module"
                value={id}
                checked={out.has(id)}
                onChange={({ target }) => {
                  const next = new Set(out);
                  if (target.checked) next.add(id);
                  else next.delete(id);
                  setOut(next);
                }}
                className="size-5 shrink-0 accent-spruce"
              />
              <span>
                {number}. {withFrench(title)} <span className="text-muted">({minutesText(minutes)})</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p role="status" className={minutes !== false || (!pending && state.saved) ? "note" : undefined}>
          {minutes !== false && `With this choice: about ${minutes} minutes a day. ${minutes > own ? `You have ${own}.` : `That fits your ${own}.`} `}
          {!pending && state.saved && "Saved."}
        </p>
        {state.error && (
          <p role="alert" className="warning">
            {state.error}
          </p>
        )}
        <button type="submit" aria-disabled={pending} className="btn justify-self-start max-sm:w-full">
          {pending ? "Saving…" : "Save my plan"}
        </button>
      </form>
    </details>
  );
}
