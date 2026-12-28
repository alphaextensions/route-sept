import { z } from "zod";
import { answersSchema, readBody, respond } from "@/lib/attempts/http";
import { finishAttempt } from "@/lib/attempts/service";

const body = z.object({ answers: answersSchema });

export async function POST(request: Request, { params }: RouteContext<"/api/attempts/[id]/finish">) {
  return respond(request, async (userId) => finishAttempt(userId, (await params).id, (await readBody(request, body)).answers));
}
