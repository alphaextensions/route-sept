import { useId, type ReactNode } from "react";

/** The words over any list of tips. The checks count, and never score. */
export const tipsTitle = (tips: ReactNode[]) => (tips.length ? "Tips, not a score" : "Nothing found, which doesn’t mean it is right");

export function TipList({ tips }: { tips: ReactNode[] }) {
  if (!tips.length) return null;
  return (
    <ul className="grid list-disc gap-2 pl-5 text-lg">
      {tips.map((tip, i) => (
        <li key={i}>{tip}</li>
      ))}
    </ul>
  );
}

/** What the automatic checks found, as a section of its own. */
export function Tips({ tips, looked, of, children }: { tips: ReactNode[]; /** The id of a heading that says which task this is about, when a page has several. */ of?: string; /** What the checks looked for. */ looked?: ReactNode; children?: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={of ? `${of} ${id}` : id} className="panel flex flex-col gap-3 p-6 sm:p-8">
      <h2 id={id} className="text-2xl">
        {tipsTitle(tips)}
      </h2>
      <TipList tips={tips} />
      {looked && <p>{looked}</p>}
      {children && <p className="text-muted">{children}</p>}
    </section>
  );
}
