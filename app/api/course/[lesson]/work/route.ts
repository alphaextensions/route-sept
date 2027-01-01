import type { NextRequest } from "next/server";
import { AttemptError } from "@/lib/attempts/errors";
import { readBody, respond } from "@/lib/attempts/http";
import { draftSchema } from "@/lib/checks/http";
import type { Draft } from "@/lib/checks/types";
import { workStepSchema } from "@/lib/course/http";
import { getWork, saveWork, type Work } from "@/lib/course/progress";

type Context = RouteContext<"/api/course/[lesson]/work">;

function stepOf(request: NextRequest): string {
  const step = workStepSchema.safeParse(request.nextUrl.searchParams.get("step"));
  if (!step.success) throw new AttemptError("INVALID");
  return step.data;
}
/** In the form of the initial test's draft, so that both use the same code in the browser. */
const draftOf = (work: Work | null): Draft => (work ? { text: work.body, rev: work.rev, writer: work.writer } : { text: "", rev: 0, writer: null });

/** The learner's own text, so it needs no access to the lesson. An empty one when there is none. */
export async function GET(request: NextRequest, { params }: Context) {
  return respond(request, async (userId) => draftOf(await getWork(userId, (await params).lesson, stepOf(request))));
}

/** Answers with the text that the server has now, which may be another device's. */
export async function PUT(request: NextRequest, { params }: Context) {
  return respond(request, async (userId) =>
    draftOf(await saveWork(userId, (await params).lesson, stepOf(request), await readBody(request, draftSchema))),
  );
}
