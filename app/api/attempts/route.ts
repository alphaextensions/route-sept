import { z } from "zod";
import { readBody, respond } from "@/lib/attempts/http";
import { startAttempt } from "@/lib/attempts/service";

// The only test there is so far.
const body = z.object({ id: z.uuid(), paper: z.literal("L"), setKind: z.literal("short") });

export async function POST(request: Request) {
  return respond(request, async (userId) => startAttempt(userId, await readBody(request, body)));
}
