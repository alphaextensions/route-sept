import { AttemptError } from "@/lib/attempts/errors";
import { readBody, respond } from "@/lib/attempts/http";
import { answerCard } from "@/lib/course/cards";
import { cardAnswerSchema, cardIdSchema } from "@/lib/course/http";

/** Keeps the answer to one phrase, once however often it is sent, and says on which day the phrase comes back. */
export async function PUT(request: Request, { params }: RouteContext<"/api/review/[card]">) {
  return respond(request, async (userId) => {
    const card = cardIdSchema.safeParse((await params).card);
    if (!card.success) throw new AttemptError("NOT_FOUND");
    const { remembered, today } = await readBody(request, cardAnswerSchema);
    const { due } = await answerCard(userId, card.data, remembered, today);
    return { due };
  });
}
