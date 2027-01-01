import type { Draft, DraftInput } from "@/lib/checks/types";
import { ApiError, createRequest } from "@/components/test-runner/api";
import { storable } from "@/lib/storable";
import type { Progress, StepInput } from "@/lib/course/progress";
import type { SessionApi } from "./lesson-session";

/** Today in the learner's own calendar, as YYYY-MM-DD. */
export function localDay(now = new Date()): string {
  const two = (number: number) => String(number).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Calls to our API about one learner's work in one lesson. */
export function createCourseApi(userId: string, lessonId: string) {
  const request = createRequest(userId);
  const path = `/api/course/${lessonId}`;

  async function requestProgress(method: string, body: object): Promise<Progress> {
    const { json } = await request(method, `${path}/progress`, body);
    // A Wi-Fi login page can answer too.
    if (typeof json.run !== "number" || typeof json.step !== "number" || !json.answers) throw new ApiError("unreachable");
    return json as unknown as Progress;
  }
  async function requestWork(method: string, stepId: string, body?: DraftInput): Promise<Draft> {
    const { text, rev, writer } = (await request(method, `${path}/work?step=${stepId}`, body)).json;
    if (typeof text !== "string" || typeof rev !== "number") throw new ApiError("unreachable");
    return { text, rev, writer: typeof writer === "string" ? writer : null };
  }

  const session: SessionApi = {
    save: (input: StepInput) => requestProgress("PUT", { ...input, today: localDay() }),
    restart: (run) => requestProgress("POST", { run }),
  };
  return {
    session,
    /** The learner's text of a writing step, as the draft of the initial test's writing part. */
    work: {
      loadDraft: (stepId: string) => requestWork("GET", stepId),
      saveDraft: (stepId: string, input: DraftInput) => requestWork("PUT", stepId, input),
    },
    /** "open": the learner has an open report about this step already, so nothing was added. */
    async report(stepId: string, note: string): Promise<"ok" | "open"> {
      const { outcome } = (await request("POST", `${path}/report`, { stepId, note: storable(note) })).json;
      if (outcome !== "ok" && outcome !== "open") throw new ApiError("unreachable");
      return outcome;
    },
  };
}
export type CourseApi = ReturnType<typeof createCourseApi>;
