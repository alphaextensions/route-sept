import { AttemptError } from "@/lib/attempts/errors";
import { respond } from "@/lib/attempts/http";
import { getAttempt } from "@/lib/attempts/service";

export async function GET(_request: Request, { params }: RouteContext<"/api/attempts/[id]">) {
  return respond(async (userId) => {
    const attempt = await getAttempt(userId, (await params).id);
    if (!attempt) throw new AttemptError("NOT_FOUND");
    return attempt;
  });
}
