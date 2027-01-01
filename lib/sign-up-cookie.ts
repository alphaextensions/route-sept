import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { env } from "@/lib/env";
import type { cookies } from "next/headers";
import { cookieOptions } from "@/lib/supabase/cookie-options";

/**
 * The password that someone chose at sign-up waits in their own browser, sealed, until the link from the mailbox is used in that
 * same browser (app/auth/confirm). Nothing about it reaches Supabase or our database before, so someone who signs up with another
 * person's address leaves no password behind in that account, whoever opens the link.
 */
export const SIGN_UP_COOKIE = "sign-up";
/** As long as an emailed link works. */
const SECONDS = 3_600;
/** It is sent to one address only, and no script on a page can read it. */
export const signUpCookieOptions = { ...cookieOptions, httpOnly: true, sameSite: "strict", path: "/auth/confirm", maxAge: SECONDS } as const;

/** Made from the server's key, so a new key makes cookies that are still waiting useless. */
const key = () => createHmac("sha256", env("SUPABASE_SERVICE_ROLE_KEY")).update("sign-up cookie").digest();
/** Part of the seal: for another address, or the link of another sign-up, it doesn't open. */
const bound = (email: string, id: string) => Buffer.from(JSON.stringify([email.toLowerCase(), id]));

export function sealSignUp(email: string, id: string, password: string, now = Date.now()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(bound(email, id));
  const sealed = Buffer.concat([cipher.update(JSON.stringify({ password, until: now + SECONDS * 1000 })), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url");
}

/** The password chosen in this browser, for this address, in the sign-up that this link belongs to, in the last hour; or null. */
export function openSignUp(cookie: string | undefined, email: string, id: string, now = Date.now()): string | null {
  if (!cookie) return null;
  try {
    const bytes = Buffer.from(cookie, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12), { authTagLength: 16 }).setAAD(bound(email, id)).setAuthTag(bytes.subarray(12, 28));
    const { password, until } = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString()) as { password: string; until: number };
    return now < until ? password : null;
  } catch {
    return null; // for another address or sign-up, changed by someone, or sealed with an older key
  }
}

/** Takes back a password that still waits for its link in this browser. */
export const forgetSignUp = (store: Awaited<ReturnType<typeof cookies>>) => void store.set(SIGN_UP_COOKIE, "", { ...signUpCookieOptions, maxAge: 0 });
