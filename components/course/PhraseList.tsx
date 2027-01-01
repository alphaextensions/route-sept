import { unbroken, withFrench } from "@/components/French";
import { HearPhrase } from "./SpeakButton";

/** French phrases with their English, each of which can be heard. */
export function PhraseList({ phrases }: { phrases: { fr: string; en: string; note?: string }[] }) {
  return (
    <ul className="panel divide-y-2 divide-line px-5 sm:px-6">
      {phrases.map(({ fr, en, note }) => (
        <li key={fr} className="flex min-h-16 items-center justify-between gap-4 py-3">
          <span className="min-w-0">
            <span lang="fr" className="block text-lg font-bold">
              {unbroken(fr)}
            </span>{" "}
            <span className="block">{withFrench(en)}</span>
            {note && <span className="block text-sm text-muted"> {withFrench(note)}</span>}
          </span>
          <HearPhrase fr={fr} />
        </li>
      ))}
    </ul>
  );
}
