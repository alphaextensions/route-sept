/** As many times as a learner can write one task, so that what is kept stays small. One digit: see `stepOfVersion`. */
export const MAX_VERSIONS = 9;
/**
 * The name that a version of a text is kept under. The first has the name of its step, the second is "w1-v2". `run`: the sitting
 * of a mock exam paper that it was written after. From the second sitting on it is in the name, as in "w1-r2-v2", so that a
 * version written on another device after an earlier sitting is never taken for one of this sitting's text.
 */
export const versionId = (step: string, version: number, run = 1) => (version === 1 ? step : `${step}${run > 1 ? `-r${run}` : ""}-v${version}`);
/** Every name that a text of this step can have, the first version first. */
export const versionIds = (step: string, run = 1) => Array.from({ length: MAX_VERSIONS }, (_, i) => versionId(step, i + 1, run));
const NAME = /^(.+?)(?:-r([2-9]|[1-9]\d{1,6}))?-v([2-9])$/;
/** What a name says: "w1-r2-v3" is the third version of step w1, written after the second sitting. */
export function readVersionId(id: string): { step: string; run: number; version: number } {
  const [, step = id, run = "1", version = "1"] = NAME.exec(id) ?? [];
  return { step, run: Number(run), version: Number(version) };
}
/** The step that a kept text belongs to. */
export const stepOfVersion = (id: string) => readVersionId(id).step;
