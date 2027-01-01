import { useId } from "react";
import { LessonText } from "./LessonText";

/** Lines to tick while the learner looks at their own work or listens to it. Not saved, unless the page does it: `ticked` are then the ticked lines. */
export function Checklist({ title, items, ticked, onTick, children }: { title: string; items: string[]; ticked?: string[]; onTick?: (item: string, on: boolean) => void; children?: string }) {
  const id = useId();
  return (
    <fieldset aria-describedby={children ? id : undefined} className="panel px-5 py-5 sm:px-8">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden="true" className="font-display text-2xl font-extrabold">
        {title}
      </p>
      {children && (
        <p id={id} className="mt-2 text-muted">
          {children}
        </p>
      )}
      <ul className="mt-3 grid">
        {items.map((item) => (
          <li key={item}>
            <label className="flex min-h-12 cursor-pointer items-start gap-3 py-2 text-lg">
              <input type="checkbox" checked={ticked?.includes(item)} onChange={onTick && (({ target }) => onTick(item, target.checked))} className="mt-0.5 size-6 shrink-0 cursor-pointer accent-spruce" />
              <span>
                <LessonText>{item}</LessonText>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
