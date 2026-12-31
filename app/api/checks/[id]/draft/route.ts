import { readBody, respond } from "@/lib/attempts/http";
import { writingSchema } from "@/lib/checks/http";
import { saveDraft } from "@/lib/checks/service";

export async function PUT(request: Request, { params }: RouteContext<"/api/checks/[id]/draft">) {
  return respond(request, async (userId) => saveDraft(userId, (await params).id, (await readBody(request, writingSchema)).body));
}
