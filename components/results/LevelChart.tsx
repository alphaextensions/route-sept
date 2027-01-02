import type { AttemptSummary } from "@/lib/attempts/types";
import { formatDate } from "@/lib/format-date";

const SHOWN = 10;
const top = (level: number) => ((10 - Math.min(10, Math.max(3, level))) / 7) * 100;

/** The level of the latest tests that gave one, oldest first, against NCLC 7. The list below it holds the same facts in words. */
export function LevelChart({ results }: { results: (Pick<AttemptSummary, "id" | "finishedAt"> & { nclc: number })[] }) {
  const tests = results.slice(0, SHOWN).reverse();
  const left = (i: number) => (i / (tests.length - 1)) * 100;
  return (
    <figure className="panel p-5 sm:p-7">
      <figcaption className="font-display text-xl font-extrabold">
        Your listening level{results.length > SHOWN && `, last ${SHOWN} tests`}
      </figcaption>
      <div className="mt-6 grid grid-cols-[auto_1fr] gap-x-6" aria-hidden="true">
        <div className="relative w-16 text-sm text-muted">
          {[10, 7, 4].map((level) => (
            <span key={level} className={`absolute -translate-y-1/2 ${level === 7 ? "font-bold text-maple" : ""}`} style={{ top: `${top(level)}%` }}>
              NCLC {level}
            </span>
          ))}
        </div>
        <div className="relative mr-3 h-48 sm:h-56">
          {[10, 7, 4].map((level) => (
            <span key={level} className={`absolute -inset-x-3 border-t-2 ${level === 7 ? "border-maple" : "border-line"}`} style={{ top: `${top(level)}%` }} />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <polyline
              points={tests.map(({ nclc }, i) => `${left(i)},${top(nclc)}`).join(" ")}
              fill="none"
              stroke="var(--listening)"
              strokeWidth="3"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {tests.map(({ id, nclc, finishedAt }, i) => (
            <span
              key={id}
              title={`${nclc < 4 ? "Below NCLC 4" : nclc >= 10 ? "NCLC 10 or higher" : `NCLC ${nclc}`}, ${formatDate(finishedAt, "UTC")} UTC`}
              className="absolute grid size-8 -translate-1/2 place-items-center rounded-full hover:bg-soft"
              style={{ left: `${left(i)}%`, top: `${top(nclc)}%` }}
            >
              <span className={`rounded-full border-3 border-background bg-listening ${i === tests.length - 1 ? "size-5" : "size-4"}`} />
            </span>
          ))}
        </div>
        <div className="col-start-2 mt-5 flex justify-between text-sm text-muted">
          <span>Oldest</span>
          <span>Latest</span>
        </div>
      </div>
    </figure>
  );
}
