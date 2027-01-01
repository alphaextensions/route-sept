/** As many times as a learner can write one task, so that what is kept stays small. One digit: see `stepOfVersion`. */
export const MAX_VERSIONS = 9;
/** The name that a version of a text is kept under. The first has the name of its step, the second is "w1-v2". */
export const versionId = (step: string, version: number) => (version === 1 ? step : `${step}-v${version}`);
/** Every name that a text of this step can have, the first version first. */
export const versionIds = (step: string) => Array.from({ length: MAX_VERSIONS }, (_, i) => versionId(step, i + 1));
/** The step that a kept text belongs to. */
export const stepOfVersion = (id: string) => id.replace(/-v[2-9]$/, "");
