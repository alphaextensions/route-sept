import type { UnfinishedAttempt } from "@/lib/attempts/types";
import { formatDate } from "@/lib/format-date";
import { scoreNow } from "./actions";
import { LocalDate } from "./LocalDate";

const When = ({ iso }: { iso: string }) => <LocalDate iso={iso} utc={`${formatDate(iso, "UTC")} UTC`} />;

/** One test without a result yet, and what the learner can do about it. */
export function Unfinished({ attempt: { id, startedAt, deadlineAt, scoredAfter, state } }: { attempt: UnfinishedAttempt }) {
  return (
    <li className="note grid gap-2">
      <h2>{{ running: "Still running", waiting: "Time is up, not scored yet", failed: "Not scored yet" }[state]}</h2>
      <p className="text-sm text-muted">
        Started <When iso={startedAt} />
      </p>
      {state === "running" && (
        <p>
          The clock runs until <When iso={deadlineAt} /> and doesn’t wait. To carry on, open the listening test on the device
          where you started it.
        </p>
      )}
      {state === "waiting" && (
        <>
          <p>
            Answers may still be on the device you used. Open the listening test there while you are online, and it sends
            them. If you can’t: from <When iso={scoredAfter} /> on, opening this page scores the test with the answers we
            have.
          </p>
          <form action={scoreNow} className="mt-1 grid gap-2">
            <input type="hidden" name="id" value={id} />
            <p id={`final-${id}`}>
              Or score it now. This is final: any answers that are only on the other device won’t count.
            </p>
            <button type="submit" aria-describedby={`final-${id}`} className="btn btn-quiet justify-self-start">
              Score it now
            </button>
          </form>
        </>
      )}
      {state === "failed" && (
        <p>Something went wrong on our side. Your answers are kept, and we try again each time you open this page.</p>
      )}
    </li>
  );
}
