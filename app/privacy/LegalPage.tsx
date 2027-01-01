import type { ReactNode } from "react";
import { formatDay } from "@/lib/format-date";
import { isDraft, isFilled, isMissing, type Operator } from "@/lib/operator";

/** The day of the last change to what the two pages say. */
const UPDATED = "2027-01-01";

export type Section = { id: string; title: string; body: ReactNode };

/** The privacy policy and the terms: a title, what it comes down to, a list of contents, then the sections. */
export function LegalPage({ title, intro, sections, operator }: { title: string; intro: ReactNode; sections: Section[]; operator: Operator }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-5 py-10 sm:py-16">
      <div className="grid gap-5">
        {isDraft(operator) && (
          <p role="note" className="warning">
            <strong>Draft: not yet reviewed.</strong>{isMissing(operator) && " Details about who runs this site are still missing. They stand in square brackets."}
          </p>
        )}
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        <p className="text-muted">
          Last updated: <time dateTime={UPDATED}>{formatDay(UPDATED, "UTC")}</time>
        </p>
        <div className="grid gap-3 text-lg">{intro}</div>
      </div>

      <nav aria-labelledby="contents">
        <h2 id="contents" className="text-2xl">
          On this page
        </h2>
        <ol className="mt-2 grid gap-x-8 sm:grid-cols-2">
          {sections.map(({ id, title }) => (
            <li key={id}>
              <a href={`#${id}`} className="link">
                {title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {sections.map(({ id, title, body }) => (
        <section key={id} aria-labelledby={id} className="grid gap-4 border-t-2 border-line pt-6">
          <h2 id={id} className="scroll-mt-6 text-2xl">
            {title}
          </h2>
          {body}
        </section>
      ))}
    </main>
  );
}

export const Subtitle = ({ children }: { children: ReactNode }) => <h3 className="mt-2 font-display text-xl font-extrabold">{children}</h3>;

export const List = ({ items }: { items: ReactNode[] }) => (
  <ul className="grid list-disc gap-2 pl-5">
    {items.map((item, i) => (
      <li key={i}>{item}</li>
    ))}
  </ul>
);

/** Where to write. Plain text while there is no address yet. */
export const Email = ({ address }: { address: string }) =>
  isFilled(address) ? (
    <a href={`mailto:${address}`} className="font-bold wrap-anywhere text-spruce underline underline-offset-4">
      {address}
    </a>
  ) : (
    <strong>{address}</strong>
  );
