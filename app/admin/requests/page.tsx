import { redirect } from "next/navigation";
import { ActionForm } from "@/components/admin/ActionForm";
import { ByWhom, LastDay, LearnerLink, NoteHelp, pageFrom, Pager, When } from "@/components/admin/parts";
import { formKey } from "@/lib/admin/form-key";
import { listRequests, type RequestRow } from "@/lib/admin/service";
import { requireStaff } from "@/lib/admin/staff";
import { staffTitle } from "@/lib/admin/title";
import { answerAccessRequest } from "../actions";

export const generateMetadata = staffTitle("Requests");

function Request({ row: { userId, email, premiumUntil, note, createdAt, answer } }: { row: RequestRow }) {
  return (
    <li className="panel grid gap-4 p-5">
      <div>
        <LearnerLink id={userId} email={email} />
        <p className="text-sm text-muted">
          Asked on <When iso={createdAt} />
          <span className="block">
            {premiumUntil ? (
              <>
                Has premium until <LastDay iso={premiumUntil} />
              </>
            ) : (
              "Has free access"
            )}
          </span>
        </p>
        <p className="mt-2 wrap-anywhere whitespace-pre-line">{note || <span className="text-muted">No message.</span>}</p>
      </div>
      {answer ? (
        <div className="border-t-2 border-line pt-3">
          <p className="wrap-anywhere">
            <strong>{answer.granted === null ? "Answered" : answer.granted ? "Accepted" : "Declined"}</strong> on <When iso={answer.at} />
            <ByWhom by={answer.by} />
          </p>
          {answer.note && <p className="wrap-anywhere">Note: {answer.note}</p>}
        </div>
      ) : (
        <ActionForm
          name={`Answer ${email}`}
          action={answerAccessRequest}
          fields={{ learner: userId, form: formKey("request", userId, createdAt) }}
          endDate
          noteLabel="Note (optional)"
          buttons={[
            { label: "Accept", answer: "accept" },
            {
              label: "Decline",
              answer: "decline",
              quiet: true,
              ask: { title: "Decline this request?", text: `${email} gets no premium. You can still give it later, on their page.`, stay: "Go back" },
            },
          ]}
        />
      )}
    </li>
  );
}

export default async function RequestsPage({ searchParams }: PageProps<"/admin/requests">) {
  await requireStaff();
  const page = pageFrom((await searchParams).page);
  const { rows, more } = await listRequests(page);
  if (page > 1 && !rows.length) redirect("/admin/requests");
  const waiting = rows.filter(({ answer }) => !answer);
  const answered = rows.filter(({ answer }) => answer);
  return (
    <main className="flex flex-col gap-8">
      <div>
        <h1 className="text-3xl sm:text-4xl">Requests</h1>
        <p className="mt-2 text-muted">Accepting gives premium at once. No email is sent: learners see it on their account page.</p>
        <NoteHelp />
      </div>
      {waiting.length > 0 ? (
        <section aria-labelledby="waiting" className="grid gap-4">
          <h2 id="waiting">Waiting, longest first</h2>
          <ul className="grid gap-4">
            {waiting.map((row) => (
              <Request key={row.userId} row={row} />
            ))}
          </ul>
        </section>
      ) : (
        page === 1 && <p>No request is waiting.</p>
      )}
      {answered.length > 0 && (
        <section aria-labelledby="answered" className="grid gap-4">
          <h2 id="answered">Answered, newest first</h2>
          <ul className="grid gap-4">
            {answered.map((row) => (
              <Request key={row.userId} row={row} />
            ))}
          </ul>
        </section>
      )}
      <Pager path="/admin/requests" page={page} more={more} />
    </main>
  );
}
