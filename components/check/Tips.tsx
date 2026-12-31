import { useId, type ReactNode } from "react";

/** What the automatic checks found. They count, and never score. */
export function Tips({ tips, children }: { tips: ReactNode[]; children?: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="panel flex flex-col gap-3 p-6 sm:p-8">
      <h2 id={id} className="text-2xl">
        {tips.length ? "Tips, not a score" : "Nothing to flag in these checks"}
      </h2>
      {tips.length > 0 && (
        <ul className="grid list-disc gap-2 pl-5 text-lg">
          {tips.map((tip, i) => (
            <li key={i}>{tip}</li>
          ))}
        </ul>
      )}
      {children && <p className="text-muted">{children}</p>}
    </section>
  );
}
