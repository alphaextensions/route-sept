import "server-only";
import { createHmac } from "node:crypto";
import { call, databaseFault } from "@/lib/attempts/database";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/** In an hour. A learner who can't find the mail asks a few times; a class at one school shares an address of the network. */
export const LINKS_PER_ADDRESS = 10;
export const LINKS_PER_CLIENT = 30;
/** Links that this visitor asked for but that Supabase refused to send. Never counted by address, or anyone could close another person's with a few quick requests. */
export const REFUSALS_PER_CLIENT = 60;

/** The database keeps no email and no network address, only what this key makes of them. */
const keyed = (kind: string, value: string) => createHmac("sha256", env("SUPABASE_SERVICE_ROLE_KEY")).update(`${kind}:${value}`).digest("hex");

const addressKey = (email: string) => keyed("email", email.toLowerCase());
const clientKey = (headers: Headers) => {
  const client = clientOf(headers);
  return client && keyed("client", client);
};
/** A refused link stays in the table under other keys, so it counts apart from those that were sent. */
const refusedKey = (key: string) => keyed("refused", key);

async function isRefusedTooOften(client: string, now: Date): Promise<boolean> {
  const { count, error } = await createAdminClient().from("sign_in_links").select("*", { count: "exact", head: true })
    .eq("client", refusedKey(client)).gt("at", new Date(now.getTime() - 3_600_000).toISOString());
  // The answer to a request for a count only has no body, so an error may come without a code.
  if (error || count === null) throw databaseFault(error ?? { code: "no count" });
  return count >= REFUSALS_PER_CLIENT;
}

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

/** Counts a link that is about to be sent. False when enough were sent to this address, asked for by this visitor, or refused to them. */
export async function mayAskForLink(email: string, headers: Headers, now = new Date()): Promise<boolean> {
  const [address, client] = [addressKey(email), clientKey(headers)];
  if (client && (await isRefusedTooOften(client, now))) return false;
  const outcome: "ok" | "too many" = await call("take_sign_in_link", {
    p_address: address,
    p_client: client,
    p_now: now.toISOString(),
    p_address_limit: LINKS_PER_ADDRESS,
    p_client_limit: LINKS_PER_CLIENT,
  });
  return outcome === "ok";
}

/** What `mayAskForLink` counted at `asked` was not sent after all, so it counts as refused instead. */
export async function countAsRefused(email: string, headers: Headers, asked: Date): Promise<void> {
  const [address, client] = [addressKey(email), clientKey(headers)];
  const { error } = await createAdminClient().from("sign_in_links").update({ address: refusedKey(address), client: client && refusedKey(client) })
    .eq("address", address).eq("at", asked.toISOString());
  if (error) throw databaseFault(error);
}

/**
 * Wrong passwords in an hour: by one visitor for one address, by one visitor for any, and by everyone together for one address.
 * The last keeps someone with many networks from guessing on, and is high, so that a stranger's few tries never stop the owner's
 * password from working. When it is reached, the owner still gets in with an emailed link, which has limits of its own.
 */
export const TRIES_PER_PAIR = 10;
export const TRIES_PER_CLIENT = 50;
export const TRIES_PER_ADDRESS = 50;

/** Counts a password that is about to be checked, as if it were wrong. Its number, or null when there were too many. */
export async function takePasswordTry(email: string, headers: Headers, now = new Date()): Promise<number | null> {
  return call("take_password_try", {
    p_address: addressKey(email),
    p_client: clientKey(headers),
    p_now: now.toISOString(),
    p_pair_limit: TRIES_PER_PAIR,
    p_client_limit: TRIES_PER_CLIENT,
    p_address_limit: TRIES_PER_ADDRESS,
  });
}

/** It was right, or couldn't be checked, so it doesn't count. */
export async function forgetPasswordTry(id: number): Promise<void> {
  const { error } = await createAdminClient().from("password_tries").delete().eq("id", id);
  if (error) throw databaseFault(error);
}
