import Link from "next/link";
import type { ReactNode } from "react";
import { LocalDate } from "@/components/LocalDate";
import type { Check } from "@/lib/checks/types";
import { noLevel } from "@/lib/exam/evidence";
import { ESTIMATE } from "@/lib/exam/level-range-text";
import { bandText, roughBand } from "@/lib/exam/rough-level";
import { formatDate } from "@/lib/format-date";
import { partNames, partPath } from "./parts";
import { tipsForSpeaking, tipsForWriting, type TaskLimits } from "./tip-text";
import { TipList, tipsTitle } from "./Tips";

function Row({ name, result, link, children }: { name: string; result: string; link?: { href: string; text: string }; children?: ReactNode }) {
  return (
    <li className="grid gap-x-6 gap-y-1 border-t-2 border-line py-5 sm:grid-cols-[8rem_1fr]">
      <h3 className="font-display text-xl font-extrabold">{name}</h3>
      <div className="grid justify-items-start gap-2">
        <p className="text-lg font-bold">{result}</p>
        {children}
        {link && (
          <Link href={link.href} className="link">
            {link.text}
          </Link>
        )}
      </div>
    </li>
  );
}

const TipsIn = ({ tips }: { tips: ReactNode[] }) => (
  <>
    <p>{tipsTitle(tips)}</p>
    <TipList tips={tips} />
  </>
);

/** A finished initial test: a rough level for listening and reading where the answers allow one, and tips for writing and speaking. */
export function CheckSummary({
  check,
  task,
  latest,
}: {
  check: Check;
  task: TaskLimits;
  /** No newer test is under way, so the pages of writing and speaking are about this one. */
  latest: boolean;
}) {
  const { writing } = check;
  const speaking = check.speaking!;
  const finishedAt = check.finishedAt!;
  return (
    <section aria-labelledby="check" className="panel p-6 sm:p-8">
      <h2 id="check" className="text-2xl sm:text-3xl">
        Your initial test
      </h2>
      <p className="mt-1 text-sm text-muted">
        <LocalDate iso={finishedAt} utc={`${formatDate(finishedAt, "UTC")} UTC`} />
      </p>
      <p className="mt-4 mb-6 text-lg">
        The goal is <strong className="text-maple">NCLC 7</strong> in each skill. Six questions give only a rough idea of your
        level. {ESTIMATE}
      </p>
      <ul>
        {(["listening", "reading"] as const).map((part) => {
          const score = check.scores[part]!;
          const without = noLevel(score);
          return (
            <Row
              key={part}
              name={partNames[part]}
              result={without ? without.label : `Rough level: ${bandText[roughBand(score.correct)]}`}
              link={{ href: `/results/${check[part].attemptId}`, text: `See the ${part} explanations` }}
            >
              <p className="text-muted">{score.correct} of {score.total} right</p>
              {without?.reasons.map((reason) => <p key={reason}>{reason}</p>)}
            </Row>
          );
        })}
        <Row
          name={partNames.writing}
          result={writing ? "Not scored" : "Text deleted"}
          link={writing && latest ? { href: partPath("writing"), text: "See your text and a model answer" } : undefined}
        >
          {writing && <TipsIn tips={tipsForWriting(writing.text, task)} />}
        </Row>
        <Row
          name={partNames.speaking}
          result={speaking.skipped ? "Skipped" : "Not scored"}
          link={latest ? { href: partPath("speaking"), text: "See ideas for the opinion question" } : undefined}
        >
          {!speaking.skipped && <TipsIn tips={tipsForSpeaking(speaking)} />}
        </Row>
      </ul>
      <p className="border-t-2 border-line pt-5 text-muted">
        The writing and speaking checks are automatic. They count things such as words and pauses, and catch a few common slips. They don’t judge the quality of your French.
      </p>
    </section>
  );
}
