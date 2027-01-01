import type { PaperSkill } from "@/content/course/steps";
import type { NextModule } from "@/lib/course/mocks";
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
  /** Those that teach the skill of this paper. */
  modules: NextModule[];
  /** Where the course has an examiner who replies in task 2: the module's place, and the lesson to open. */
  withReplies: { number: number; lesson: string } | null;
};
export const noText: Draft = { text: "", rev: 0, writer: null };

/** The papers imitate documents and studies, so every page that shows one says this. */
export const INVENTED =
  "The documents, people, studies and figures in this practice exam are invented for practice and are not real facts or rules.";
/** What a device without a French voice does in the papers that speak. */
export const NO_VOICE: Partial<Record<PaperSkill, string>> = {
  listening: "Without a voice, this paper gives you the texts to read instead, so it is no practice of listening. Its clock runs all the same.",
  speaking: "Without a voice, you read the examiner’s questions instead of hearing them.",
};
export const NO_LEVEL = "This is practice, not an exam score or an NCLC level: only the real exam gives one.";

/** Beside a counted result, where a learner looks for a level. */
export const WHY_NO_LEVEL =
  "Why no level? The questions of the real exam are tried out on many people first, so their difficulty is known. The course wrote this paper and nobody has measured it, so a level would be a guess. What the thirds do tell you is how hard a text can get before you lose answers, and what to work on next.";

/** Over every model answer of a mock exam. */
export const MODEL = "This model was written by the course, at about the level to aim for. It isn’t a marked answer of a real candidate.";

/** The same for task 2 of speaking, which is an exchange. */
export const EXCHANGE =
  "This is one possible exchange, written by the course at about the level to aim for. Your questions can be different: look at how each one takes up the reply before it.";

/** How each paper goes, said before its clock starts. */
export const HOW: Record<PaperSkill, string[]> = {
  listening: [
    "39 questions, from easier to harder. The four answers are in sight while you listen.",
    "Each recording plays once, when you press the button. The question comes after it.",
    "You can’t go back to an earlier question.",
    "The recordings are read by this device’s French voice, not by people. In the exam they sound different: real people hesitate, and there can be several speakers.",
    "A wrong answer costs nothing, so always choose one.",
  ],
  reading: [
    "39 questions, from easier to harder, each with its own text.",
    "You can move between the questions and change your answers until you finish.",
    "A wrong answer costs nothing, so leave no question empty.",
  ],
  writing: [
    "The exam gives 60 minutes for the three tasks, which are done in order: 1, 2, 3.",
    "This page lets you move between them, so plan your time.",
    "Tips, a checklist and a model answer come at the end. Nobody marks your texts.",
  ],
  speaking: [
    "Three tasks, one after the other. Each has its own clock, so there is no clock for the whole paper.",
    "You record each answer once. At the end you can play all three, with a checklist and a model answer.",
    "Your recordings stay in this page’s memory. They are gone when you leave or reload it.",
  ],
};
