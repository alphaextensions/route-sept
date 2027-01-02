import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { withFrench } from "@/components/French";
import { ActionForm } from "@/components/admin/ActionForm";
import { AuditList } from "@/components/admin/AuditList";
import { Facts, LastDay, NoteHelp, When } from "@/components/admin/parts";
import { formKey } from "@/lib/admin/form-key";
import { lessonName, lessonPath } from "@/lib/admin/lessons";
import { getLearner, LATEST, type LearnerDetail } from "@/lib/admin/service";
import { requireStaff } from "@/lib/admin/staff";
import { staffTitle } from "@/lib/admin/title";
import { course } from "@/lib/course/content";
import { courseOverview, type ModuleRow } from "@/lib/course/overview";
import { getProgress } from "@/lib/course/progress";
import { noLevel, type Score } from "@/lib/exam/evidence";
import { bandText, roughBand } from "@/lib/exam/rough-level";
import { formatDay } from "@/lib/format-date";
import { endPremium, givePremium } from "../../actions";

// Without the email, which would stay in the browser's history.
export const generateMetadata = staffTitle("A learner");

function accessState({ startsAt, expiresAt, revokedAt }: LearnerDetail["access"][number], now: number) {
  if (revokedAt) return <>ended by staff on <When day iso={revokedAt} /></>;
  if (Date.parse(expiresAt) <= now) return "ran out";
  return Date.parse(startsAt) > now ? "not begun yet" : "open now";
}

/** "3 of 6, 4 answered: About NCLC 5 to 6". */
function scoreText(score: Score): string {
  return `${score.correct} of ${score.total}, ${score.answered} answered: ${noLevel(score)?.label ?? bandText[roughBand(score.correct)]}`;
}

function checkpointText({ lessons }: ModuleRow): string {
  const checkpoint = lessons.find(({ kind }) => kind === "checkpoint");
  if (!checkpoint || checkpoint.state === "new") return "Checkpoint not taken";
  if (!checkpoint.result) return "Checkpoint begun";
  const { firstRight, marked } = checkpoint.result;
  return `Checkpoint ${checkpoint.state === "failed" ? "not passed yet" : "passed"}: ${firstRight} of ${marked} right first time`;
}

export default async function LearnerPage({ params }: PageProps<"/admin/learners/[id]">) {
  await requireStaff();
  const id = z.uuid().safeParse((await params).id);
  const learner = id.success ? await getLearner(id.data) : null;
  if (!learner) notFound();
  const { email, premiumUntil, access, initialTest, request, reports, audit } = learner;
  const progress = courseOverview(course.modules, await getProgress(learner.id), premiumUntil !== null);
  // eslint-disable-next-line react-hooks/purity -- rendered once, on the server
  const now = Date.now();
  const section = "grid gap-4 border-t-2 border-line pt-6";
  const latest = <p className="text-sm text-muted">Only the latest {LATEST} are shown.</p>;
  return (
    <main className="flex flex-col gap-8">
      <div>
        <Link href="/admin/learners" prefetch={false} className="link">
          Back to the learners
        </Link>
        <h1 className="mt-1 text-2xl wrap-anywhere sm:text-3xl">{email}</h1>
      </div>
      <Facts
        facts={[
          ["Access", premiumUntil ? <>Premium until <LastDay iso={premiumUntil} /></> : "Free"],
          ["Lessons and checkpoints done", `${progress.done} of ${progress.total}`],
          ["Last active", learner.lastActive ? <When iso={learner.lastActive} /> : "Never"],
          ["Exam date", learner.testDate ? formatDay(learner.testDate, "UTC") : "Not set"],
          ["Joined", <When key="joined" day iso={learner.joined} />],
          [
            "Initial test",
            initialTest ? (
              <>
                <When day iso={initialTest.finishedAt} />
                <span className="block font-normal">
                  Listening {scoreText(initialTest.listening)}
                </span>
                <span className="block font-normal">
                  Reading {scoreText(initialTest.reading)}
                </span>
              </>
            ) : (
              "Not finished"
            ),
          ],
        ]}
      />

      <section aria-labelledby="premium" className={section}>
        <h2 id="premium">Premium</h2>
        <NoteHelp />
        {request && !request.handledAt && (
          <div className="note">
            <p>This learner’s request for access is waiting. Giving premium here doesn’t answer it.</p>
            <Link href="/admin/requests" prefetch={false} className="link">
              Answer it with the other requests
            </Link>
          </div>
        )}
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <div className="panel grid gap-3 p-5">
            <h3 className="font-display text-lg font-extrabold">{premiumUntil ? "Give longer premium" : "Give premium"}</h3>
            <ActionForm
              name="Give premium"
              action={givePremium}
              fields={{ learner: learner.id, form: formKey("premium.give", learner.id, learner.formState) }}
              endDate
              noteLabel="Reason (optional)"
              buttons={[{ label: "Give premium" }]}
            />
          </div>
          {premiumUntil && (
            <div className="panel grid gap-3 p-5">
              <h3 className="font-display text-lg font-extrabold">End premium</h3>
              <ActionForm
                name="End premium"
                action={endPremium}
                fields={{ learner: learner.id, form: formKey("premium.end", learner.id, learner.formState) }}
                noteLabel="Reason (optional)"
                buttons={[
                  {
                    label: "End premium",
                    quiet: true,
                    ask: {
                      title: "End premium now?",
                      text: `The premium lessons lock at once for ${email}. Their progress and texts are kept.`,
                      stay: "Keep premium",
                    },
                  },
                ]}
              />
            </div>
          )}
        </div>
        <h3 className="font-bold">History</h3>
        {access.length === 0 ? (
          <p>This learner has never had premium.</p>
        ) : (
          <ul className="grid list-disc gap-1 pl-5">
            {access.map((period) => (
              <li key={period.id}>
                <When day iso={period.startsAt} /> to <LastDay iso={period.expiresAt} />, {accessState(period, now)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="progress" className={section}>
        <h2 id="progress">Progress by module</h2>
        <ol className="divide-y-2 divide-line">
          {progress.modules.map((module, i) => (
            <li key={module.id} className="grid gap-x-6 py-2.5 lg:grid-cols-[minmax(0,1fr)_7rem_22rem]">
              <span>
                {i + 1}. {withFrench(module.title)}
              </span>
              <span className={module.done ? "font-bold" : "text-muted"}>
                {module.done} of {module.lessons.length} done
              </span>
              <span className="text-muted">{checkpointText(module)}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="contact" className={section}>
        <h2 id="contact">Request and reports</h2>
        {!request && reports.length === 0 && <p>This learner has asked for nothing and reported nothing.</p>}
        {request && (
          <div>
            <p className="font-bold">
              Asked for access on <When day iso={request.createdAt} />, {request.handledAt ? <>answered on <When day iso={request.handledAt} /></> : "waiting"}
            </p>
            {request.note && <p className="wrap-anywhere whitespace-pre-line">{request.note}</p>}
          </div>
        )}
        {reports.length > 0 && (
          <ul className="grid gap-3">
            {reports.map(({ id, lessonId, stepId, note, createdAt, resolved }) => (
              <li key={id}>
                <Link href={lessonPath(lessonId, stepId)} prefetch={false} className="link">
                  <span>
                    {withFrench(lessonName(lessonId))}
                    {stepId && `, step ${stepId}`}
                  </span>
                </Link>
                <p className="text-sm text-muted">
                  Reported on <When day iso={createdAt} />, {resolved ? "resolved" : "open"}
                </p>
                {note && <p className="wrap-anywhere whitespace-pre-line">{note}</p>}
              </li>
            ))}
          </ul>
        )}
        {reports.length === LATEST && latest}
      </section>

      <section aria-labelledby="audit" className={section}>
        <h2 id="audit">What staff did</h2>
        {audit.length === 0 ? <p>Nothing yet.</p> : <AuditList entries={audit} />}
        {audit.length === LATEST && latest}
      </section>
    </main>
  );
}
