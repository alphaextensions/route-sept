import Link from "next/link";
import type { ExtraTime } from "@/lib/exam/extra-time";

/** Where something timed starts: the learner's extra time, or where to turn it on. */
export function ExtraTimeNote({ extra }: { extra: ExtraTime }) {
  return (
    <p className={extra ? "note" : "text-muted"}>
      {extra ? `Your extra time is on: you have ${extra}% more time here than in the exam. ` : "Do you need more time? "}
      <Link href="/account#extra-time" prefetch={false} className="inline-flex min-h-11 items-center font-bold text-spruce underline underline-offset-4">
        {extra ? "Change it in your account" : "Turn on extra time in your account"}
      </Link>
      .
    </p>
  );
}
