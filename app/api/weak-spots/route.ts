import { z } from "zod";
import { readBody, respond } from "@/lib/attempts/http";
import { answerDrill } from "@/lib/course/weak-spots-store";

const id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const schema = z.strictObject({ paper: id, step: id, position: z.int().min(0).max(3) });

/** Marks the answer to one question of a drill, and says why. The same one sent again counts once. */
export async function PUT(request: Request) {
  return respond(request, async (userId) => answerDrill(userId, await readBody(request, schema)));
}
