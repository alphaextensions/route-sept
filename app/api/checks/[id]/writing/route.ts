import { readBody, respond } from "@/lib/attempts/http";
import { writingSchema } from "@/lib/checks/http";
import { submitWriting } from "@/lib/checks/service";

export async function POST(request: Request, { params }: RouteContext<"/api/checks/[id]/writing">) {
  return respond(request, async (userId) => submitWriting(userId, (await params).id, (await readBody(request, writingSchema)).body));
}
