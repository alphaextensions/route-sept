import "server-only";
import { createHmac } from "node:crypto";
import { call, databaseFault } from "@/lib/attempts/database";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/** In an hour. A learner who can't find the mail asks a few times; a class at one school shares an address of the network. */
export const LINKS_PER_ADDRESS = 10;
export const LINKS_PER_CLIENT = 30;

/** The database keeps no email and no network address, only what this key makes of them. */
const keyed = (kind: string, value: string) => createHmac("sha256", env("SUPABASE_SERVICE_ROLE_KEY")).update(`${kind}:${value}`).digest("hex");

const addressKey = (email: string) => keyed("email", email.toLowerCase());

/**
 * Whoever asks, by the address of their network. The host sets this header itself, and drops one that a visitor sent. Null when
 * there is none, or when it is this very machine, as in development. Of an IPv6 address the first half: the rest is the visitor's to change.
 */
export function clientOf(headers: Headers): string | null {
  const address = (headers.get("x-forwarded-for") ?? "").split(",")[0].trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");
  if (!address || address === "::1" || address.startsWith("127.")) return null;
  if (!address.includes(":")) return address;
  const [start, end = ""] = address.split("::");
  const groups = start.split(":").filter(Boolean);
  if (address.includes("::")) while (groups.length + end.split(":").filter(Boolean).length < 8) groups.push("0");
  return [...groups, ...end.split(":")].slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}

/** Counts a link that is about to be sent. False when enough were sent to this address, or asked for by this visitor. */
export async function mayAskForLink(email: string, headers: Headers, now = new Date()): Promise<boolean> {
  const client = clientOf(headers);
  const outcome: "ok" | "too many" = await call("take_sign_in_link", {
    p_address: addressKey(email),
    p_client: client && keyed("client", client),
    p_now: now.toISOString(),
    p_address_limit: LINKS_PER_ADDRESS,
    p_client_limit: LINKS_PER_CLIENT,
  });
  return outcome === "ok";
}

/** Takes back what `mayAskForLink` counted at `asked`, because the link was not sent after all. */
export async function giveBackLink(email: string, asked: Date): Promise<void> {
  const { error } = await createAdminClient().from("sign_in_links").delete().eq("address", addressKey(email)).eq("at", asked.toISOString());
  if (error) throw databaseFault(error);
}
