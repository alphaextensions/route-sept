import { readBody, respond } from "@/lib/attempts/http";
import { draftSchema } from "@/lib/checks/http";
import { openDraft, saveDraft } from "@/lib/checks/service";

type Context = RouteContext<"/api/checks/[id]/draft">;

export async function GET(request: Request, { params }: Context) {
  return respond(request, async (userId) => openDraft(userId, (await params).id));
}

/** Answers with the draft that the server has now, which may be another device's. */
export async function PUT(request: Request, { params }: Context) {
  return respond(request, async (userId) => saveDraft(userId, (await params).id, await readBody(request, draftSchema)));
}
