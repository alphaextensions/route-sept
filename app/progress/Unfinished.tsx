import Link from "next/link";
import { LocalDate } from "@/components/LocalDate";
import type { UnfinishedAttempt } from "@/lib/attempts/types";
import { formatDate } from "@/lib/format-date";
import { scoreNow } from "./actions";
import { OnThisDevice } from "./OnThisDevice";

const When = ({ iso }: { iso: string }) => <LocalDate iso={iso} utc={`${formatDate(iso, "UTC")} UTC`} />;

/** Opens this very test, which sends the answers stored in this browser. Finishes it when its time is up. */
const OpenTest = ({ id }: { id: string }) => (
  <Link href={`/practice/listening?attempt=${id}`} className="btn mt-1 justify-self-start">
    Open the listening test
  </Link>
);

function Running({ id, userId, deadlineAt }: UnfinishedAttempt & { userId: string }) {
  const elsewhere = <p>To carry on, open the listening test on the device where you started it.</p>;
  return (
    <>
      <p>
        The clock runs until <When iso={deadlineAt} /> and doesn’t wait.
      </p>
      <OnThisDevice userId={userId} id={id} here={<OpenTest id={id} />} elsewhere={elsewhere} unknown={elsewhere} />
    </>
  );
}

function Waiting({ id, userId, scoredAfter }: UnfinishedAttempt & { userId: string }) {
  const elsewhere = (
    <div className="grid gap-2">
      <p>
        Answers may still be on the device you used. Open the listening test there while you are online, and it sends
        them. If you can’t: from <When iso={scoredAfter} /> on, opening this page scores the test with the answers we
        have.
      </p>
      <form action={scoreNow} className="mt-1 grid gap-2">
        <input type="hidden" name="id" value={id} />
        <p id={`final-${id}`}>
          Or score it now. This is final: answers that haven’t been sent, from this device or another, won’t count.
        </p>
        <button type="submit" aria-describedby={`final-${id}`} className="btn btn-quiet justify-self-start">
          Score it now
        </button>
      </form>
    </div>
  );
  return (
    <OnThisDevice
      userId={userId}
      id={id}
      here={
        <>
          <p>You took this test on this device, and it may still hold answers. Open the test to send them and see your result.</p>
          <OpenTest id={id} />
        </>
      }
      elsewhere={elsewhere}
      unknown={
        <div className="grid gap-2">
          {elsewhere}
          <OpenTest id={id} />
        </div>
      }
    />
  );
}

/** One test without a result yet, and what the learner can do about it. */
export function Unfinished({ attempt, userId }: { attempt: UnfinishedAttempt; userId: string }) {
  const { state, startedAt } = attempt;
  return (
    <li className="note grid gap-2">
      <h2>{{ running: "Still running", waiting: "Time is up, not scored yet", failed: "Not scored yet" }[state]}</h2>
      <p className="text-sm text-muted">
        Started <When iso={startedAt} />
      </p>
      {state === "running" && <Running {...attempt} userId={userId} />}
      {state === "waiting" && <Waiting {...attempt} userId={userId} />}
      {state === "failed" && (
        <p>Something went wrong on our side. Your answers are kept, and we try again each time you open this page.</p>
      )}
    </li>
  );
}
