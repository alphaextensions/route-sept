import { readBody, respond } from "@/lib/attempts/http";
import { reportSchema } from "@/lib/course/http";
import { reportProblem } from "@/lib/course/reports";

export async function POST(request: Request, { params }: RouteContext<"/api/course/[lesson]/report">) {
  return respond(request, async (userId) => {
    const { stepId, note } = await readBody(request, reportSchema);
    return { outcome: await reportProblem(userId, (await params).lesson, stepId, note) };
  });
}
