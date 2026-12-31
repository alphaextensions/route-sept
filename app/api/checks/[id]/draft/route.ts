import { readBody, respond } from "@/lib/attempts/http";
import { draftSchema } from "@/lib/checks/http";
import { saveDraft } from "@/lib/checks/service";

export async function PUT(request: Request, { params }: RouteContext<"/api/checks/[id]/draft">) {
  return respond(request, async (userId) => {
    const { body, rev } = await readBody(request, draftSchema);
    return saveDraft(userId, (await params).id, body, rev);
  });
}
