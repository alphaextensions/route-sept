import "server-only";
import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { logFault } from "@/lib/log";
import { AttemptError } from "./errors";
import { LEARNER_HEADER } from "./learner-header";

const statusOf = {
  NOT_FOUND: 404,
  LOCKED: 403,
  ALREADY_FINISHED: 409,
  INVALID: 400,
  TOO_MANY_TESTS: 429,
  TOO_MANY_REPORTS: 429,
} as const;

function send(status: number, body?: unknown): Response {
  const headers = { "Cache-Control": "private, no-store" };
  return body === undefined ? new Response(null, { status: 204, headers }) : Response.json(body, { status, headers });
}

/** Whether one of our own pages sent this. Something that is no browser may say nothing about it: it has no visitor's cookies to misuse. */
function fromThisSite({ headers }: Request): boolean {
  const site = headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = headers.get("origin");
  return origin === null || URL.parse(origin)?.host === (headers.get("x-forwarded-host") ?? headers.get("host"));
}

/**
 * Runs `work` for the signed-in user and sends what it returns, or `{ error: code }`. A page says which
 * learner it was made for: someone else may have signed in since, in another tab.
 */
export async function respond(request: Request, work: (userId: string) => Promise<unknown>): Promise<Response> {
  if (request.method !== "GET" && !fromThisSite(request)) return send(403, { error: "OTHER_SITE" });
  let user;
  try {
    user = await apiUser();
  } catch (error) {
    logFault("Attempt request refused, sign-in could not be checked:", error);
    return send(503, { error: "SIGN_IN_UNAVAILABLE" });
  }
  if (!user) return send(401, { error: "SIGNED_OUT" });
  const madeFor = request.headers.get(LEARNER_HEADER);
  if (madeFor !== null && madeFor !== user.id) return send(403, { error: "OTHER_ACCOUNT" });

  return answerOf(() => work(user.id));
}

/** Sends what `work` returns, or `{ error: code }`. By itself it asks nobody who they are. */
export async function answerOf(work: () => Promise<unknown>): Promise<Response> {
  try {
    return send(200, await work());
  } catch (error) {
    if (error instanceof AttemptError) return send(statusOf[error.code], { error: error.code });
    logFault("Attempt request failed:", error);
    return send(500, { error: "SERVER_ERROR" });
  }
}

/** Far above the longest text or answers that a page sends. */
const MAX_BODY_BYTES = 256_000;

/** The body as text, or an error as soon as it is larger than we take: not every sender says the size first, or says it truly. */
async function textOf({ headers, body }: Request): Promise<string> {
  if (Number(headers.get("content-length")) > MAX_BODY_BYTES) throw new AttemptError("INVALID");
  const decoder = new TextDecoder();
  let [text, size] = ["", 0];
  const reader = body?.getReader();
  for (let piece; (piece = (await reader?.read())?.value); ) {
    size += piece.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader!.cancel();
      throw new AttemptError("INVALID");
    }
    text += decoder.decode(piece, { stream: true });
  }
  return text + decoder.decode();
}

export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await textOf(request).then(JSON.parse).catch(() => undefined));
  if (!parsed.success) throw new AttemptError("INVALID");
  return parsed.data;
}

/** Questions whose recording failed. A page from before this was asked for doesn’t send it. */
export const readAsTextSchema = z.array(z.string()).max(39).default([]);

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
