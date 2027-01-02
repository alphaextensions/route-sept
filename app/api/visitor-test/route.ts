import { z } from "zod";
import { answerOf, readAsTextSchema, readBody } from "@/lib/attempts/http";
import { dealVisitorTest, markVisitorTest, visitorScript } from "@/lib/attempts/visitor";

const body = z.discriminatedUnion("do", [
  z.object({ do: z.literal("start"), id: z.uuid() }),
  /** For a recording that failed to play. */
  z.object({ do: z.literal("script"), itemId: z.string() }),
  z.object({
    do: z.literal("finish"),
    id: z.uuid(),
    answers: z.array(z.object({ itemId: z.string(), position: z.literal([0, 1, 2, 3]).nullable() })).max(12),
    readAsText: readAsTextSchema,
  }),
]);

/** The short listening test for anyone. It reads and writes no account, and stores nothing. */
export async function POST(request: Request) {
  return answerOf(async () => {
    const asked = await readBody(request, body);
    if (asked.do === "start") return dealVisitorTest(asked.id);
    return asked.do === "script" ? { script: visitorScript(asked.itemId) } : markVisitorTest(asked.id, asked.answers, asked.readAsText);
  });
}
