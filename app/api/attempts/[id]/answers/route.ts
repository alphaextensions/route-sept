import { z } from "zod";
import { answersSchema, readBody, respond } from "@/lib/attempts/http";
import { saveAnswers } from "@/lib/attempts/service";

const body = z.object({ answers: answersSchema, currentIndex: z.int().min(0) });

export async function PUT(request: Request, { params }: RouteContext<"/api/attempts/[id]/answers">) {
  return respond(request, async (userId) => {
    const { answers, currentIndex } = await readBody(request, body);
    return saveAnswers(userId, (await params).id, answers, currentIndex);
  });
}
