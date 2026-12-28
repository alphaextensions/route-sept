import "server-only";
import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { AttemptError } from "./errors";

const statusOf = { NOT_FOUND: 404, ALREADY_FINISHED: 409, INVALID: 400 } as const;

function send(status: number, body?: unknown): Response {
  const headers = { "Cache-Control": "private, no-store" };
  return body === undefined ? new Response(null, { status: 204, headers }) : Response.json(body, { status, headers });
}

/** For the logs. Never the message, which could quote a learner's answers. */
function codeOf(error: unknown) {
  const { code, name } = error as Error & { code?: string | number };
  return code ?? name;
}

/** Runs `work` for the signed-in user and sends what it returns, or `{ error: code }`. */
export async function respond(work: (userId: string) => Promise<unknown>): Promise<Response> {
  let user;
  try {
    user = await apiUser();
  } catch (error) {
    console.error("Attempt request refused, sign-in could not be checked:", codeOf(error));
    return send(503, { error: "SIGN_IN_UNAVAILABLE" });
  }
  if (!user) return send(401, { error: "SIGNED_OUT" });

  try {
    return send(200, await work(user.id));
  } catch (error) {
    if (error instanceof AttemptError) return send(statusOf[error.code], { error: error.code });
    console.error("Attempt request failed:", codeOf(error));
    return send(500, { error: "SERVER_ERROR" });
  }
}

export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) throw new AttemptError("INVALID");
  return parsed.data;
}

export const answersSchema = z
  .array(
    z.object({
      itemId: z.string(),
      position: z.literal([0, 1, 2, 3]).nullable(),
      answeredAt: z.iso.datetime(),
      rev: z.int().min(1).max(1_000_000),
    }),
  )
  .max(39);
