import type { Answers, Progress } from "./progress";
import type { Mock, Module, Paper } from "./content";
import type { Result } from "./result";

export type PaperRow = Mock["papers"][number] & {
  /** It was finished once. */
  done: boolean;
  /** Its page shows a result: it wasn't started again since. */
  hasResult: boolean;
  /** The best run's result. Null in writing and speaking, which nobody marks. */
  result: Result | null;
  /** In listening: that result is of a sitting with recordings read as text. Known only while that sitting is the latest. */
  withText: boolean;
  /** Tasks done in the latest finished run, in writing and speaking. */
  tasks: number | null;
};
export type MockRow = Omit<Mock, "papers"> & { papers: PaperRow[]; done: number };

function rowOf(paper: Mock["papers"][number], progress: Progress | undefined): PaperRow {
  if (!progress?.doneAt) return { ...paper, done: false, hasResult: false, result: null, withText: false, tasks: null };
  const { firstRight, marked, answers, runMarked, runFirstRight, asText } = progress;
  return {
    ...paper, done: true, hasResult: runMarked !== null,
    result: marked ? { firstRight: firstRight!, marked } : null,
    withText: !!asText?.length && runMarked === marked && runFirstRight === firstRight,
    tasks: marked || runMarked === null ? null : Object.values(answers).filter(({ right }) => right).length,
  };
}
export const mockRows = (mocks: Mock[], progress: Map<string, Progress>): MockRow[] =>
  mocks.map((mock) => {
    const papers = mock.papers.map((paper) => rowOf(paper, progress.get(paper.id)));
    return { ...mock, papers, done: papers.filter(({ done }) => done).length };
  });

/** So many whole mock exams are part of the plan. The course has more: those are extra practice, and no page asks for them. */
export const MOCKS_IN_PLAN = 3;
/** One a fortnight is still in time, so from then on the next one is offered wherever the learner is in the course. */
const DAYS_PER_MOCK = 14;
/** Those that the plan still asks for: what was begun, then the others in the order of the course. Any mock exam that is finished counts toward the three. */
export function plannedMocks(mocks: MockRow[]): MockRow[] {
  const left = mocks.filter(({ done, papers }) => done < papers.length);
  const begun = left.filter(({ done }) => done > 0);
  return [...begun, ...left.filter(({ done }) => done === 0)].slice(0, Math.max(0, MOCKS_IN_PLAN - (mocks.length - left.length)));
}
/** What their papers still take. */
export const minutesOfMocks = (mocks: MockRow[]) => mocks.flatMap(({ papers }) => papers).reduce((sum, { done, minutes }) => sum + (done ? 0 : minutes), 0);
/** The one to offer today, of those in the plan: one that was begun, or after a module that is done, or because the exam is near. `daysLeft` null: no exam to come. */
export const mockToOffer = (planned: MockRow[], passed: Set<string>, daysLeft: number | null): MockRow | null =>
  planned.find(({ done }) => done > 0) ?? planned.find(({ after }) => passed.has(after)) ?? (daysLeft !== null && daysLeft >= 0 && daysLeft <= DAYS_PER_MOCK * planned.length ? (planned[0] ?? null) : null);

/** "31 of 39 right", "3 of 3 tasks done", "35 minutes". */
export function paperStanding({ skill, done, result, withText, tasks, minutes }: PaperRow): string {
  if (result) return `Done: ${result.firstRight} of ${result.marked} right${withText ? ", practice with text" : ""}`;
  if (done) return tasks === null ? "Done" : `Done: ${tasks} of 3 tasks`;
  return skill === "speaking" ? `About ${minutes} minutes` : `${minutes} minutes`;
}

export const THIRDS = ["The easier third", "The middle third", "The harder third"] as const;
/** A module to go over, with its place in the course. */
export type NextModule = { id: string; number: number; title: string };
/** The modules that teach a skill, from easier to harder as the course has them. */
export const skillModules = (modules: Pick<Module, "id" | "title" | "skill">[], skill: Module["skill"]): NextModule[] =>
  modules.flatMap((module, i) => (module.skill === skill ? [{ id: module.id, number: i + 1, title: module.title }] : []));

/** From this share on, a third needs no module of its own. Only for the advice: it says nothing about the exam. */
const MOST = 0.7;
/**
 * The questions go from easier to harder, so each third of the paper says something of its own. `next`: the module to go over, the
 * first one of the skill for the easier third and so on; null when most answers were right (`most`), or when no module teaches the skill.
 */
export function byThird(steps: Pick<Paper["steps"][number], "id">[], answers: Answers, modules: NextModule[] = []) {
  const size = Math.ceil(steps.length / 3);
  return THIRDS.map((name, i) => {
    const own = steps.slice(i * size, (i + 1) * size);
    const right = own.filter(({ id }) => answers[id]?.right).length;
    const most = right >= MOST * own.length;
    const next = !most ? (modules[Math.min(i, modules.length - 1)] ?? null) : null;
    return { name, first: i * size + 1, last: i * size + own.length, right, total: own.length, most, next };
  });
}
