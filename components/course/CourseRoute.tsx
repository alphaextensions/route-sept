import { durationText, moduleTimes, skillTimes } from "@/lib/course/offer";
import { skillNames, type CourseSkill } from "./skills";

const fills: Record<CourseSkill, string> = {
  exam: "bg-muted",
  grammar: "bg-text",
  listening: "bg-listening",
  reading: "bg-reading",
  writing: "bg-writing",
  speaking: "bg-speaking",
};
const list = (numbers: number[]) => `${numbers.length === 1 ? "Module" : "Modules"} ${numbers.join(" and ")}`;

/** The course as a road of twelve stretches, each as long as its module takes, and the time that goes to each skill. */
export function CourseRoute() {
  return (
    <div className="grid gap-6">
      <div aria-hidden="true" className="flex gap-0.5 sm:gap-1">
        {moduleTimes.map(({ number, skill, minutes }) => (
          <span
            key={number}
            style={{ flexGrow: minutes }}
            className={`grid h-11 basis-0 place-items-center font-display text-sm font-extrabold text-background first:rounded-l-xl last:rounded-r-xl sm:h-14 sm:text-lg ${fills[skill]}`}
          >
            {number}
          </span>
        ))}
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
        {skillTimes.map(({ skill, modules, minutes }) => (
          <div key={skill}>
            <dt className="flex items-center gap-2 font-bold">
              <span aria-hidden="true" className={`size-3.5 shrink-0 rounded ${fills[skill]}`} />
              {skillNames[skill]}
            </dt>
            <dd>{durationText(minutes)}</dd>
            <dd className="text-sm text-muted">{list(modules)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
