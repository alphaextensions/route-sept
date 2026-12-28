import type { AttemptResult } from "@/lib/attempts/types";

export type Reviewed = AttemptResult["review"][number];
const LETTERS = ["A", "B", "C", "D"];

/** The result of one question, in words and as a shape: never in colour only. */
function outcomeOf({ chosen, right }: Reviewed) {
  if (chosen === null) return { word: "No answer", icon: <path d="M7 12h10" />, look: "border-dashed border-control" };
  if (chosen === right) return { word: "Right", icon: <path d="m6 12.5 4 4 8-9" />, look: "border-spruce bg-spruce text-on-spruce" };
  return { word: "Wrong", icon: <path d="m7 7 10 10M17 7 7 17" />, look: "border-text" };
}

const stroke = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.5, "aria-hidden": true } as const;

/** French puts a space inside « » and before ? ! : ; which must not end a line. */
const unbroken = (text: string) => text.replace(/(?<=«) | (?=[»?!:;])/g, "\u00a0");

/** Explanations are in English and quote the recording between French quotation marks. */
const withFrench = (text: string) =>
  unbroken(text).split(/(«[^»]*»)/).map((part, i) => (i % 2 ? <span key={i} lang="fr">{part}</span> : part));

/** One question of a finished test. Opens by itself in the browser, without JavaScript. */
export function QuestionReview({ number, item }: { number: number; item: Reviewed }) {
  const { word, icon, look } = outcomeOf(item);
  return (
    <details id={`question-${number}`} className="group scroll-mt-4 border-b border-line">
      <summary className="flex -mx-2 min-h-14 cursor-pointer list-none items-center gap-3 rounded-xl px-2 py-3 hover:bg-soft [&::-webkit-details-marker]:hidden">
        <span className={`grid size-8 shrink-0 place-items-center rounded-full border-2 ${look}`}>
          <svg {...stroke} className="size-5">
            {icon}
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted">{word}</span>
          <span className="font-bold">
            {number}. <span lang="fr">{unbroken(item.question)}</span>
          </span>
        </span>
        <svg {...stroke} className="size-5 shrink-0 text-muted group-open:rotate-180">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="grid gap-4 pt-1 pb-6">
        {item.chosen === null && <p>You left this question blank.</p>}
        <ul className="grid gap-2">
          {item.options.map((option, position) => {
            const right = position === item.right;
            const chosen = position === item.chosen;
            return (
              <li
                key={position}
                className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-xl border-2 px-3.5 py-2.5 ${
                  right ? "border-spruce bg-soft" : chosen ? "border-text" : "border-line"
                }`}
              >
                <span className="font-display font-bold text-muted">{LETTERS[position]}</span>
                <span lang="fr">{unbroken(option)}</span>
                {(right || chosen) && (
                  <span className="col-start-2 flex flex-wrap gap-x-4 text-sm font-bold">
                    {right && <span className="text-spruce"><span aria-hidden="true">✓ </span>Right answer</span>}
                    {chosen && <span>{!right && <span aria-hidden="true">✗ </span>}Your answer</span>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <div>
          <h3 className="font-bold">Why</h3>
          <p>{withFrench(item.why)}</p>
        </div>
        <div className="note">
          <h3 className="font-bold">Transcript</h3>
          <p lang="fr" className="whitespace-pre-line">
            {unbroken(item.script)}
          </p>
        </div>
      </div>
    </details>
  );
}
