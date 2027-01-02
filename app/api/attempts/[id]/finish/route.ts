import { z } from "zod";
import { answersSchema, readAsTextSchema, readBody, respond } from "@/lib/attempts/http";
import { finishAttempt } from "@/lib/attempts/service";

const body = z.object({ answers: answersSchema, readAsText: readAsTextSchema });

export async function POST(request: Request, { params }: RouteContext<"/api/attempts/[id]/finish">) {
  return respond(request, async (userId) => {
    const now = new Date();
    const { answers, readAsText } = await readBody(request, body);
    return finishAttempt(userId, (await params).id, answers, now, readAsText);
  });
}
