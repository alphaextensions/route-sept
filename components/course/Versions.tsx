import { useId, type ReactNode } from "react";
import { checksMade, goneTipTexts, tipsForWriting, tipTexts, type TaskLimits } from "@/components/check/tip-text";
import { TipList } from "@/components/check/Tips";
import { wordsText } from "@/components/check/words-text";
import { MAX_VERSIONS } from "@/lib/course/versions";
import { compareVersions } from "@/lib/exam/compare";

const Text = ({ children }: { children: string }) => (
  <p lang="fr" className="note text-lg wrap-anywhere whitespace-pre-wrap">
    {children}
  </p>
);
const Fold = ({ title, children }: { title: string; children: ReactNode }) => (
  <details>
    <summary className="flex min-h-11 cursor-pointer items-center font-bold">{title}</summary>
    <div className="grid gap-3 pt-2">{children}</div>
  </details>
);

export const TICKS_KEPT = "Your ticks are kept on this device only.";

/** While a task is written again: the text before, closed until the learner asks for it. `onCopy`: null when it would replace what is in the box. */
export function LastText({ version, text, task, onCopy }: { version: number; text: string; task: TaskLimits; onCopy: (() => void) | null }) {
  return (
    <div className="panel px-5 py-2">
      <Fold title={`See version ${version} and its tips`}>
        <Text>{text}</Text>
        <TipList tips={tipsForWriting(text, task)} />
        {onCopy && (
          <div>
            <button type="button" onClick={onCopy} className="link cursor-pointer">
              Copy version {version} into the box
            </button>
          </div>
        )}
      </Fold>
    </div>
  );
}

export function WriteAgain({ version, onClick, describedBy }: { version: number; onClick: () => void; describedBy?: string }) {
  if (version >= MAX_VERSIONS) return <p className="text-muted">You have written this text {MAX_VERSIONS} times, which is as many versions as we keep.</p>;
  return (
    <div className="grid gap-2">
      <div>
        <button type="button" onClick={onClick} aria-describedby={describedBy} className="btn btn-quiet max-sm:w-full">
          Write it again
        </button>
      </div>
      <p className="text-muted">You get an empty box for the same task, and can look at this text while you write. It is kept. Then you see which tips are gone.</p>
    </div>
  );
}

/** What the same checks find in two versions. No score: they only count, and look for certain slips. */
export function VersionsCompared({ texts, version, earlier, task, checklist, ticks, of }: {
  /** Every version, the first one first. */
  texts: string[];
  /** The one on the page, and the one it is compared with. */
  version: number;
  earlier: number;
  task: TaskLimits;
  checklist: string[];
  ticks: { before: string[]; after: string[] };
  /** The id of a heading that says which task this is about, when a page has several. */
  of?: string;
}) {
  const id = useId();
  const [before, after] = [texts[earlier - 1], texts[version - 1]];
  const { fixed, remaining, added, words } = compareVersions(before, after, { ...task, message: task.task === 1 });
  const hadAny = fixed.length + remaining.length > 0;
  const ticked = (items: string[]) => checklist.filter((item) => items.includes(item)).length;
  const older = texts.flatMap((text, i) => (i + 1 < earlier && text.trim() ? [{ text, version: i + 1 }] : []));
  return (
    <section aria-labelledby={of ? `${of} ${id}` : id} className="panel flex flex-col gap-4 p-6 sm:p-8">
      <h2 id={id} className="text-2xl">
        Version {earlier} and version {version}
      </h2>
      <dl className="grid gap-2 text-lg">
        <div>
          <dt className="inline font-bold">Length: </dt>
          <dd className="inline">
            {wordsText(words.before)} then, {words.after} now. The task asks for {task.minWords} to {task.maxWords}.
          </dd>
        </div>
        <div>
          <dt className="inline font-bold">Checklist: </dt>
          <dd className="inline">
            {ticked(ticks.before)} of {checklist.length} ticked then, {ticked(ticks.after)} now.
          </dd>
        </div>
      </dl>
      <Group title="Fixed" tips={goneTipTexts(fixed)}>
        {hadAny ? `The tips for version ${earlier} are all still there.` : `The checks found nothing in version ${earlier}.`}
      </Group>
      {remaining.length > 0 && <Group title="Still there" tips={tipTexts(remaining)} />}
      {added.length > 0 && <Group title="New" tips={tipTexts(added)} />}
      {!remaining.length && !added.length && <p>The checks find nothing in version {version}, which doesn’t mean it is right.</p>}
      <p>{checksMade(after, task)}</p>
      <p className="text-muted">These checks catch only certain slips and don’t judge your text.</p>
      <div>
        <Fold title="See both versions">
          <div className="grid gap-4 sm:grid-cols-2">
            {[earlier, version].map((number) => (
              <div key={number} className="grid content-start gap-2">
                <h3 className="font-bold">Version {number}</h3>
                <Text>{texts[number - 1]}</Text>
              </div>
            ))}
          </div>
        </Fold>
        {older.map(({ text, version }) => (
          <Fold key={version} title={`See version ${version}`}>
            <Text>{text}</Text>
          </Fold>
        ))}
      </div>
    </section>
  );
}

const Group = ({ title, tips, children }: { title: string; tips: ReactNode[]; children?: string }) => (
  <div className="grid gap-2">
    <h3 className="font-display text-xl font-extrabold">{title}</h3>
    {tips.length ? <TipList tips={tips} /> : <p>{children}</p>}
  </div>
);
