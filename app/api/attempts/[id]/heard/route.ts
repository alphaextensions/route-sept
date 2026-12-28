import { z } from "zod";
import { readBody, respond } from "@/lib/attempts/http";
import { markHeard } from "@/lib/attempts/service";

const body = z.object({ itemId: z.string(), failed: z.boolean() });

export async function POST(request: Request, { params }: RouteContext<"/api/attempts/[id]/heard">) {
  return respond(request, async (userId) => {
    const { itemId, failed } = await readBody(request, body);
    return markHeard(userId, (await params).id, itemId, failed);
  });
}
