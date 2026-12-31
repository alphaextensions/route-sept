import { markQuoted, unbroken, withFrench } from "@/components/French";
import { languagesOf } from "@/lib/course/language";
import type { Line } from "./speak-text";

/** The text of a recording. `why`: the explanation, once the answer is given: the words that it quotes are marked. */
export function Script({ lines, why }: { lines: Line[]; why?: string }) {
  const twoVoices = new Set(lines.map((line) => line.voice)).size > 1;
  return (
    <div className="note grid gap-3 py-4">
      {lines.map(({ voice, text }, i) => (
        <p key={i} className="text-lg leading-relaxed">
          {twoVoices && <span className="block text-sm text-muted">{voice === "F" ? "Woman" : "Man"}</span>}
          <span lang="fr" className="whitespace-pre-line">
            {why ? markQuoted(text, why) : unbroken(text)}
          </span>
        </p>
      ))}
      {why?.includes("«") && <Marked />}
    </div>
  );
}

/** The text of a reading question, in the same way. */
export function ReadingText({ text, why }: { text: string; why?: string }) {
  return (
    <div className="note grid gap-3 py-4">
      <p lang="fr" className="text-lg leading-relaxed whitespace-pre-line">
        {why ? markQuoted(text, why) : unbroken(text)}
      </p>
      {why?.includes("«") && <Marked />}
    </div>
  );
}
const Marked = () => <p className="text-sm text-muted">The marked words are the ones quoted in the explanation.</p>;

/** A question, which can be in either language. */
export const questionLang = (text: string) => (languagesOf([text])[0] === "fr" ? "fr" : undefined);
export const questionText = (text: string) => (questionLang(text) ? unbroken(text) : withFrench(text));
