import "server-only";
import { createHmac } from "node:crypto";
import { call, databaseFault } from "@/lib/attempts/database";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/** In an hour. A learner who can't find the mail asks a few times; a class at one school shares an address of the network. */
export const LINKS_PER_ADDRESS = 10;
/**
 * Links for a forgotten password, counted apart: an address without an account gets no mail from these, so they must not use up the
 * links that always mail one. Few, because each also makes the next link of any kind wait a minute.
 */
export const PASSWORD_LINKS_PER_ADDRESS = 3;
/** "sign-in": also confirms a new address. */
export type LinkKind = "sign-in" | "password";
export const LINKS_PER_CLIENT = 30;
/**
 * Between two links to one address, whatever they are for. Longer than the wait that Supabase keeps itself, which only an address with
 * an account has to wait out: so Supabase never refuses what this let through. The local setting is shorter, to suit the tests.
 */
const waitSeconds = () => Number(process.env.LINK_WAIT_SECONDS) || 60;

/** The database keeps no email and no network address, only what this key makes of them. */
const keyed = (kind: string, value: string) => createHmac("sha256", env("SUPABASE_SERVICE_ROLE_KEY")).update(`${kind}:${value}`).digest("hex");

const addressKey = (email: string) => keyed("email", email.toLowerCase());
const clientKey = (headers: Headers) => {
  const client = clientOf(headers);
  return client && keyed("client", client);
};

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

/**
 * Counts a link that is about to be sent. "too many" when enough were asked for with this address or by this visitor, "wait" when one was
 * for this address a moment ago. It is counted also when nothing is sent in the end: only an address with an account gets to that point.
 */
export async function takeLink(email: string, kind: LinkKind, headers: Headers, now = new Date()): Promise<"ok" | "too many" | "wait"> {
  return call("take_sign_in_link", {
    p_address: addressKey(email),
    p_client: clientKey(headers),
    p_now: now.toISOString(),
    p_kind: kind,
    p_address_limit: kind === "password" ? PASSWORD_LINKS_PER_ADDRESS : LINKS_PER_ADDRESS,
    p_client_limit: LINKS_PER_CLIENT,
    p_wait: waitSeconds(),
  });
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
