import { unbroken, withFrench } from "@/components/French";
import { FrenchWords, WordsHint } from "@/components/FrenchWords";
import { languagesOf } from "@/lib/course/language";
import type { Line } from "./speak-text";

/**
 * The text of a recording. `why`: the explanation, once the answer is given: the words that it quotes are marked, and every
 * word can be tapped for its meaning. Never before that.
 */
export function Script({ lines, why }: { lines: Line[]; why?: string }) {
  const twoVoices = new Set(lines.map((line) => line.voice)).size > 1;
  return (
    <div className="note grid gap-3 py-4">
      {lines.map(({ voice, text }, i) => (
        <p key={i} className="text-lg leading-relaxed">
          {twoVoices && <span className="block text-sm text-muted">{voice === "F" ? "Woman" : "Man"}</span>}
          <span lang="fr" className="whitespace-pre-line">
            {why ? <FrenchWords text={text} why={why} /> : unbroken(text)}
          </span>
        </p>
      ))}
      {why?.includes("«") && <Marked />}
      {why && <WordsHint />}
    </div>
  );
}

/** The text of a reading question, in the same way. */
export function ReadingText({ text, why }: { text: string; why?: string }) {
  return (
    <div className="note grid gap-3 py-4">
      <p lang="fr" className="text-lg leading-relaxed whitespace-pre-line">
        {why ? <FrenchWords text={text} why={why} /> : unbroken(text)}
      </p>
      {why?.includes("«") && <Marked />}
      {why && <WordsHint />}
    </div>
  );
}
const Marked = () => <p className="text-sm text-muted">The marked words are the ones quoted in the explanation.</p>;

/** A question, which can be in either language. */
export const questionLang = (text: string) => (languagesOf([text])[0] === "fr" ? "fr" : undefined);
/** `marked`: the answer is given, so its words may show their meaning. */
export const questionText = (text: string, marked = false) => (!questionLang(text) ? withFrench(text) : marked ? <FrenchWords text={text} /> : unbroken(text));
