import Link from "next/link";
import type { ReactNode } from "react";
import { LocalDate } from "@/components/LocalDate";
import type { By } from "@/lib/admin/service";
import { formatDate, formatDay } from "@/lib/format-date";
import { SITE_TIME_ZONE } from "@/lib/site-time";

/** A moment in the staff member's own time. `day`: only the date. */
export const When = ({ iso, day }: { iso: string; day?: boolean }) => (
  <LocalDate iso={iso} day={day} utc={`${day ? formatDay(iso, "UTC") : formatDate(iso, "UTC")} (UTC)`} />
);

/** The last day of premium, on the site's clock: the day that staff chose, wherever they are. */
export const LastDay = ({ iso }: { iso: string }) => <time dateTime={iso}>{formatDay(iso, SITE_TIME_ZONE)}</time>;

/** Who did something, as far as the record says. */
export const ByWhom = ({ by }: { by: By | null }) => by && <> by {by.email ?? "a deleted account"}</>;

export const learnerPath = (id: string) => `/admin/learners/${id}`;
/** An email, as the way to that learner's page. */
export const LearnerLink = ({ id, email }: { id: string; email: string }) => (
  <Link href={learnerPath(id)} prefetch={false} className="link min-w-0 wrap-anywhere">
    {email}
  </Link>
);

export const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;
export const count = (number: number, one: string, more = `${one}s`) => `${number.toLocaleString("en-CA")} ${number === 1 ? one : more}`;

/** Facts with their names, in columns where there is room. */
export const Facts = ({ facts }: { facts: [name: string, value: ReactNode][] }) => (
  <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
    {facts.map(([name, value]) => (
      <div key={name}>
        <dt className="text-sm text-muted">{name}</dt>
        <dd className="font-bold">{value}</dd>
      </div>
    ))}
  </dl>
);

/** The number in ?page=2. Anything else is the first page. */
export const pageFrom = (value: string | string[] | undefined) =>
  typeof value === "string" && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 1;

/** `path` may have a question of its own, such as ?access=free. */
export function Pager({ path, page, more, of }: { path: string; page: number; more: boolean; of?: number }) {
  if (page === 1 && !more) return null;
  const to = (number: number) => (number === 1 ? path : `${path}${path.includes("?") ? "&" : "?"}page=${number}`);
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center gap-x-6 gap-y-2">
      {page > 1 && (
        <Link href={to(page - 1)} prefetch={false} className="link">
          Previous page
        </Link>
      )}
      <span className="text-muted">
        Page {page}
        {of && ` of ${of}`}
      </span>
      {more && (
        <Link href={to(page + 1)} prefetch={false} className="link">
          Next page
        </Link>
      )}
    </nav>
  );
}

/** What the forms on a page have in common, said once. They refer to it by its id. */
export const NoteHelp = () => (
  <p id="note-help" className="text-muted">
    Notes and reasons are for staff only. They stay in the audit, also after an account is deleted, unless staff remove them there. Leave out names and contact details.
  </p>
);
