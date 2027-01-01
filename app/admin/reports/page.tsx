import Link from "next/link";
import { redirect } from "next/navigation";
import { withFrench } from "@/components/French";
import { ActionForm } from "@/components/admin/ActionForm";
import { ByWhom, LearnerLink, NoteHelp, pageFrom, Pager, When } from "@/components/admin/parts";
import { stepNames, stepText } from "@/components/course/step-names";
import { formKey } from "@/lib/admin/form-key";
import { lessonName, lessonPath } from "@/lib/admin/lessons";
import { listReports, type ReportRow } from "@/lib/admin/service";
import { requireStaff } from "@/lib/admin/staff";
import { staffTitle } from "@/lib/admin/title";
import { getLesson } from "@/lib/course/content";
import { resolveProblemReport } from "../actions";

export const generateMetadata = staffTitle("Reports");

/** Reports about the same step stand next to each other in the list. */
function byStep(rows: ReportRow[]): ReportRow[][] {
  const groups: ReportRow[][] = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last && last[0].lessonId === row.lessonId && last[0].stepId === row.stepId) last.push(row);
    else groups.push([row]);
  }
  return groups;
}

/** The reports on one step, under the step that they are about. */
function Group({ rows }: { rows: ReportRow[] }) {
  const [{ lessonId, stepId }] = rows;
  const steps = getLesson(lessonId)?.steps ?? [];
  const at = steps.findIndex(({ id }) => id === stepId);
  const step = steps[at];
  return (
    <li className="panel grid gap-3 p-5">
      <div>
        <h3 className="font-bold">{withFrench(lessonName(lessonId))}</h3>
        {step ? (
          <p>
            Step {at + 1}, {stepNames[step.type].toLowerCase()}: {withFrench(stepText(step))}
          </p>
        ) : (
          <p className="text-muted">{stepId ? `Step ${stepId} is no longer in this lesson.` : "The report names no step."}</p>
        )}
        <Link href={lessonPath(lessonId, step && stepId)} prefetch={false} className="link">
          {step ? "See this step with its answer" : "See the lesson"}
        </Link>
      </div>
      <ul className="grid gap-4">
        {rows.map(({ id, userId, email, note, createdAt, resolved }) => (
          <li key={id} className="grid gap-3 border-t-2 border-line pt-3">
            <div>
              <p className="wrap-anywhere whitespace-pre-line">{note || <span className="text-muted">No note.</span>}</p>
              <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
                <LearnerLink id={userId} email={email} />
                <When iso={createdAt} />
              </p>
            </div>
            {resolved ? (
              <div>
                <p className="wrap-anywhere">
                  <strong>Resolved</strong> on <When iso={resolved.at} />
                  <ByWhom by={resolved.by} />
                </p>
                {resolved.note && <p className="wrap-anywhere">Note: {resolved.note}</p>}
              </div>
            ) : (
              <ActionForm
                name={`Resolve the report of ${email}`}
                action={resolveProblemReport}
                fields={{ report: id, form: formKey("report", id) }}
                noteLabel="Note (optional)"
                buttons={[{ label: "Resolve", quiet: true }]}
              />
            )}
          </li>
        ))}
      </ul>
    </li>
  );
}

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  await requireStaff();
  const page = pageFrom((await searchParams).page);
  const { rows, more } = await listReports(page);
  if (page > 1 && !rows.length) redirect("/admin/reports");
  const open = byStep(rows.filter(({ resolved }) => !resolved));
  const resolved = byStep(rows.filter(({ resolved }) => resolved));
  return (
    <main className="flex flex-col gap-8">
      <div>
        <h1 className="text-3xl sm:text-4xl">Problem reports</h1>
        <p className="mt-2 text-muted">What learners say is wrong in a lesson. Lessons are files, so a mistake is corrected there, then resolved here.</p>
        <NoteHelp />
      </div>
      {open.length > 0 ? (
        <section aria-labelledby="open" className="grid gap-4">
          <h2 id="open">Open, by lesson and step</h2>
          <ul className="grid gap-4">
            {open.map((group) => (
              <Group key={group[0].id} rows={group} />
            ))}
          </ul>
        </section>
      ) : (
        page === 1 && <p>No report is open.</p>
      )}
      {resolved.length > 0 && (
        <section aria-labelledby="resolved" className="grid gap-4">
          <h2 id="resolved">Resolved, newest first</h2>
          <ul className="grid gap-4">
            {resolved.map((group) => (
              <Group key={group[0].id} rows={group} />
            ))}
          </ul>
        </section>
      )}
      <Pager path="/admin/reports" page={page} more={more} />
    </main>
  );
}
