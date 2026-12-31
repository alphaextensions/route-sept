import { z } from "zod";
import { readBody, respond } from "@/lib/attempts/http";
import { startAttempt } from "@/lib/attempts/service";

// The short listening test, and the listening and reading of the four-skill test.
const body = z.discriminatedUnion("setKind", [
  z.object({ id: z.uuid(), paper: z.literal("L"), setKind: z.literal("short") }),
  z.object({ id: z.uuid(), paper: z.enum(["L", "R"]), setKind: z.literal("level") }),
]);

export async function POST(request: Request) {
  return respond(request, async (userId) => startAttempt(userId, await readBody(request, body)));
}
