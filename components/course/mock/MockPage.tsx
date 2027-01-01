import Link from "next/link";
import { ExtraTimeNote } from "@/components/ExtraTimeNote";
import { paperStanding, type MockRow } from "@/lib/course/mocks";
import type { ExtraTime } from "@/lib/exam/extra-time";
import { skillNames } from "../skills";
import { INVENTED, NO_LEVEL } from "./words";

/** A mock exam: its four papers, and what each one gave. */
export function MockPage({ mock, extra }: { mock: MockRow; extra: ExtraTime }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10">
      <div className="grid gap-3">
        <Link href="/learn" prefetch={false} className="link">
          The course
        </Link>
        <h1 className="text-4xl sm:text-5xl">{mock.title}</h1>
        <p className="text-lg">
          A whole practice exam in the shape of TCF Canada: four papers, each against the clock. Together they take almost three hours, so
          take one paper at a time if you like, in any order.
        </p>
        <p>
          Taken again, a paper has the same questions. The course has eight mock exams: the study plan counts three, and the others are extra practice. Keep one for the last weeks before your exam.
        </p>
        <p>
          In the exam room, the four parts come one after the other. Nothing is marked right or wrong before the end of a paper. {NO_LEVEL} After listening and reading you see a level as a range: an estimate, not an official result.
        </p>
        <p>
          Afterwards, short drills bring back the questions you got wrong:{" "}
          <Link href="/practice/weak-spots" prefetch={false} className="font-bold text-spruce underline underline-offset-4">
            practise your weak spots
          </Link>
          .
        </p>
        <p className="note">{INVENTED}</p>
        <ExtraTimeNote extra={extra} />
      </div>
      <ul className="grid gap-3">
        {mock.papers.map((paper) => (
          <li key={paper.id}>
            <Link href={`/learn/${paper.id}`} prefetch={false} className="panel flex min-h-20 items-center justify-between gap-4 px-5 py-4 hover:border-spruce hover:bg-soft">
              <span>
                <span className="block font-display text-xl font-extrabold">{skillNames[paper.skill]}</span>{" "}
                <span className="block text-muted">{paperStanding(paper)}</span>
              </span>
              <span className="shrink-0 font-bold text-spruce underline underline-offset-4">{paper.hasResult ? "See the result" : "Open"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
