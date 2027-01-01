import { readBody, respond } from "@/lib/attempts/http";
import { speakingSchema } from "@/lib/checks/http";
import { finishSpeaking } from "@/lib/checks/service";

export async function POST(request: Request, { params }: RouteContext<"/api/checks/[id]/speaking">) {
  return respond(request, async (userId) => finishSpeaking(userId, (await params).id, await readBody(request, speakingSchema)));
}
