import { courseFacts } from "@/lib/course/offer";

const { all, free } = courseFacts;

const stops = [
  {
    title: "Find where you stand",
    text: "Take the initial test in all four skills. You get a rough NCLC level for listening and reading, and tips, not a score, for writing and speaking.",
    ready: "Open now, free",
  },
  {
    title: "Work through the course",
    text: `The first module is free. Premium opens the other ${all.modules - free.modules}: take them in order, or start with the skill that holds you back. A daily page tells you what comes next.`,
    ready: "First module open now, free",
  },
  {
    title: "Sit the whole exam",
    text: "Take full practice exams, all four papers against the clock, until the real one feels familiar.",
    ready: null,
  },
];

// A winding road seen from above. The box is stretched to the height of the list.
const way = "M50 0C50 50 40 90 50 130S95 240 95 315 50 440 50 500 5 610 5 685 50 820 50 870 50 950 50 1000";

function Road({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 100 1000" preserveAspectRatio="none" className={className} aria-hidden="true">
      <path d={way} className="way-edge" />
      <path d={way} className="way" />
      <path d={way} className="way-dash" />
    </svg>
  );
}

/** The three stages from the first test to the exam, along a road that is driven as the page scrolls. */
export function Journey() {
  return (
    <div className="journey">
      <Road className="journey-road journey-snow" />
      <Road className="journey-road journey-driven" />
      <ol className="grid gap-20 lg:gap-28">
        {stops.map(({ title, text, ready }, i) => (
          <li key={title} className="journey-stop">
            <span className="journey-number" aria-hidden="true">
              {i + 1}
            </span>
            <div>
              <h3 className="font-display text-2xl font-extrabold">{title}</h3>
              <p className="mt-2">{text}</p>
              <p className={`mt-2 font-bold ${ready ? "text-spruce" : "text-muted"}`}>{ready ?? "We’re building this"}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
