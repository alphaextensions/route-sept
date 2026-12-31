import Link from "next/link";
import { withFrench } from "@/components/French";
import { lessonName, lessonPath } from "@/lib/admin/lessons";
import type { AuditEntry } from "@/lib/admin/service";
import { LearnerLink, When } from "./parts";

function Action({ action, until, place }: AuditEntry) {
  const end = until && (
    <>
      , until <When day iso={until} />
    </>
  );
  switch (action) {
    case "premium.give":
      return <>Gave premium{end}</>;
    case "premium.end":
      return "Ended premium";
    case "request.grant":
      return <>Accepted the request for access{end}</>;
    case "request.decline":
      return "Declined the request for access";
    case "report.resolve":
      return place ? (
        <>
          Resolved a report on{" "}
          <Link href={lessonPath(place.lessonId, place.stepId)} prefetch={false} className="text-spruce underline underline-offset-4">
            {withFrench(lessonName(place.lessonId))}
            {place.stepId && `, step ${place.stepId}`}
          </Link>
        </>
      ) : (
        "Resolved a report"
      );
    case "scripts/staff.ts add":
      return "Made staff";
    case "scripts/staff.ts remove":
      return "No longer staff";
    default:
      return action;
  }
}

/** What staff did. `about`: name the learner too, where the page isn't about one. */
export function AuditList({ entries, about = false }: { entries: AuditEntry[]; about?: boolean }) {
  return (
    <ul className="divide-y-2 divide-line border-y-2 border-line">
      {entries.map((entry) => (
        <li key={entry.id} className="grid gap-x-6 py-3 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="min-w-0">
            <p className="font-bold">
              <Action {...entry} />
            </p>
            {about && entry.learner && (
              <p className="flex flex-wrap items-center gap-x-2">
                {entry.learner.email ? <LearnerLink id={entry.learner.id} email={entry.learner.email} /> : "An account that was deleted"}
              </p>
            )}
            {entry.note && <p className="wrap-anywhere">Note: {entry.note}</p>}
          </div>
          <p className="text-sm wrap-anywhere text-muted">
            <span className="block">
              <When iso={entry.at} />
            </span>
            by {entry.staff ?? (entry.action.startsWith("scripts/") ? "the owner’s script" : "a deleted account")}
          </p>
        </li>
      ))}
    </ul>
  );
}
