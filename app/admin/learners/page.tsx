import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { count, LearnerLink, pageFrom, Pager, When } from "@/components/admin/parts";
import { ACCESS_FILTERS, listLearners, PER_PAGE, type AccessFilter } from "@/lib/admin/service";
import { SEARCH_COOKIE, SEARCH_PATH } from "@/lib/admin/settings";
import { requireStaff } from "@/lib/admin/staff";
import { searchLearners } from "../actions";

export const metadata: Metadata = { title: "Learners · Staff · Route Sept" };

const filterNames: Record<AccessFilter, string> = { all: "Everyone", premium: "Premium", free: "Free" };
const pathOf = (access: AccessFilter) => (access === "all" ? SEARCH_PATH : `${SEARCH_PATH}?access=${access}`);

export default async function LearnersPage({ searchParams }: PageProps<"/admin/learners">) {
  await requireStaff();
  const query = await searchParams;
  const access = ACCESS_FILTERS.find((filter) => filter === query.access) ?? "all";
  const page = pageFrom(query.page);
  const search = (await cookies()).get(SEARCH_COOKIE)?.value ?? "";
  const { rows, total } = await listLearners({ search, access, page });
  if (page > 1 && !rows.length) redirect(pathOf(access));
  const pages = Math.ceil(total / PER_PAGE);
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-3xl sm:text-4xl">Learners</h1>
      <div className="grid gap-4">
        <form action={searchLearners} role="search" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="access" value={access} />
          <div className="grid min-w-0 grow gap-1 sm:max-w-md">
            <label htmlFor="search" className="font-bold">
              Email, or how it begins
            </label>
            {/* The key: a new search puts its own words in the field. */}
            <input key={search} id="search" name="search" type="search" defaultValue={search} maxLength={254} autoComplete="off" autoCapitalize="none" spellCheck={false} className="field w-full" />
          </div>
          <button type="submit" className="btn">
            Search
          </button>
        </form>
        <nav aria-label="Filter by access" className="-ml-3.5 flex flex-wrap">
          {ACCESS_FILTERS.map((filter) => (
            <Link
              key={filter}
              href={pathOf(filter)}
              prefetch={false}
              aria-current={filter === access ? "true" : undefined}
              className="inline-flex min-h-11 items-center rounded-xl px-3.5 font-bold hover:bg-soft aria-[current]:text-spruce aria-[current]:underline aria-[current]:decoration-3 aria-[current]:underline-offset-6"
            >
              {filterNames[filter]}
            </Link>
          ))}
        </nav>
        <div role="status" className="flex flex-wrap items-center gap-x-5">
          <p className="wrap-anywhere">
            {count(total, "learner")}
            {access !== "all" && ` with ${access === "premium" ? "premium" : "free access"}`}
            {search && <> whose email begins with “{search}”</>}
          </p>
        </div>
        {search && (
          <form action={searchLearners}>
            <input type="hidden" name="access" value={access} />
            <button type="submit" className="link cursor-pointer">
              Clear the search
            </button>
          </form>
        )}
      </div>
      {rows.length > 0 && (
        <ul className="divide-y-2 divide-line border-y-2 border-line">
          {rows.map(({ id, email, joined, premiumUntil, lessonsDone, lastActive }) => (
            <li key={id} className="grid gap-x-6 py-2 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_minmax(0,1.1fr)] lg:items-center">
              <LearnerLink id={id} email={email} />
              <span className={premiumUntil ? "font-bold" : "text-muted"}>
                {premiumUntil ? (
                  <>
                    Premium until <When day iso={premiumUntil} />
                  </>
                ) : (
                  "Free"
                )}
              </span>
              <span>{count(lessonsDone, "lesson")} finished</span>
              <span>{lastActive ? <>Active <When day iso={lastActive} /></> : "Never active"}</span>
              <span className="text-muted">
                Joined <When day iso={joined} />
              </span>
            </li>
          ))}
        </ul>
      )}
      <Pager path={pathOf(access)} page={page} more={page < pages} of={pages} />
    </main>
  );
}
