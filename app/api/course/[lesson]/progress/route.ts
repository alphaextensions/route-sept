import { readBody, respond } from "@/lib/attempts/http";
import { progressSchema, restartSchema } from "@/lib/course/http";
import { restartLesson, saveStep } from "@/lib/course/progress";

type Context = RouteContext<"/api/course/[lesson]/progress">;

/** Answers with the progress that the server has now, which may be of a run begun on another device. */
export async function PUT(request: Request, { params }: Context) {
  return respond(request, async (userId) => {
    const { today, ...input } = await readBody(request, progressSchema);
    return saveStep(userId, (await params).lesson, input, today);
  });
}

/** Starts the lesson again. */
export async function POST(request: Request, { params }: Context) {
  return respond(request, async (userId) =>
    restartLesson(userId, (await params).lesson, (await readBody(request, restartSchema)).run),
  );
}
