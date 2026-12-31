import type { PaperSkill } from "@/content/course/steps";
import type { Paper } from "@/lib/course/content";
import type { ExtraTime } from "@/lib/exam/extra-time";
import type { Draft } from "@/lib/checks/types";
import type { Progress } from "@/lib/course/progress";

/** What the page of a paper gets from the server. */
export type PaperProps = {
  userId: string;
  /** This learner's own, so that options stand in another order for someone else. */
  seed: string;
  paper: Pick<Paper, "id" | "mockId" | "skill" | "title" | "minutes" | "steps">;
  /** What the server has. */
  saved: Progress | null;
  /** The learner's saved texts, by writing step. */
  texts: Record<string, Draft>;
  extra: ExtraTime;
};
export const noText: Draft = { text: "", rev: 0, writer: null };

/** The papers imitate documents and studies, so every page that shows one says this. */
export const INVENTED =
  "The documents, people, studies and figures in this practice exam are invented for practice and are not real facts or rules.";
export const NO_LEVEL = "This is practice, not an exam score or an NCLC level: only the real exam gives one.";

/** How each paper goes, said before its clock starts. */
export const HOW: Record<PaperSkill, string[]> = {
  listening: [
    "39 questions, from easier to harder. The four answers are in sight while you listen.",
    "Each recording plays once, when you press the button. The question comes after it.",
    "You can’t go back to an earlier question.",
    "A wrong answer costs nothing, so always choose one.",
  ],
  reading: [
    "39 questions, from easier to harder, each with its own text.",
    "You can move between the questions and change your answers until you finish.",
    "A wrong answer costs nothing, so leave no question empty.",
  ],
  writing: [
    "Three tasks share one clock, and you can move between them.",
    "Tips, a checklist and a model answer come at the end. Nobody marks your texts.",
  ],
  speaking: [
    "Three tasks, one after the other. Each has its own clock, so there is no clock for the whole paper.",
    "You record each answer once. At the end you can play all three, with a checklist and a model answer.",
    "Your recordings stay in this page’s memory. They are gone when you leave or reload it.",
  ],
};
