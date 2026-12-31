import type { ReactNode } from "react";
import { withFrench } from "@/components/French";
import type { Module } from "@/lib/course/content";
import { skillNames, type CourseSkill } from "./skills";

const discs: Record<CourseSkill, string> = {
  exam: "border-spruce text-spruce",
  grammar: "border-spruce text-spruce",
  listening: "border-listening text-listening",
  reading: "border-reading text-reading",
  writing: "border-writing text-writing",
  speaking: "border-speaking text-speaking",
};

/** One module of the course, which opens to show what is in it. `status`: said after its skill and level. */
export function ModulePanel({
  module,
  number,
  open,
  status,
  heading: Heading = "h2",
  children,
}: {
  module: Pick<Module, "title" | "summary" | "skill" | "level">;
  number: number;
  open: boolean;
  status: string;
  heading?: "h2" | "h3";
  children: ReactNode;
}) {
  return (
    <details open={open} className="panel group px-4 sm:px-6">
      <summary className="-mx-2 flex min-h-20 cursor-pointer list-none items-center gap-4 rounded-2xl px-2 py-4 [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-full border-2 font-display text-lg font-extrabold ${discs[module.skill]}`}>
          {number}
        </span>
        <span className="min-w-0 flex-1">
          <Heading className="font-display text-lg leading-snug font-extrabold sm:text-xl">
            <span className="sr-only">Module {number}: </span>
            {withFrench(module.title)}
          </Heading>{" "}
          <span className="block text-sm text-muted">
            {skillNames[module.skill]}, {module.level}. {status}
          </span>
        </span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-5 shrink-0 text-muted group-open:rotate-180">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="border-t-2 border-line pt-3 pb-4">
        <p className="pb-2 text-muted">{withFrench(module.summary)}</p>
        {children}
      </div>
    </details>
  );
}
