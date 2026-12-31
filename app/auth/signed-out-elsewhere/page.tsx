import type { Metadata } from "next";
import Link from "next/link";
import { CardPage } from "@/components/CardPage";
import { safeNext } from "@/lib/next-path";

export const metadata: Metadata = { title: "You are signed in · Route Sept" };

/** Shown once, after a sign-in that made the account safe and ended its other sessions (lib/first-sign-in.ts). */
export default async function SignedOutElsewherePage({ searchParams }: PageProps<"/auth/signed-out-elsewhere">) {
  const { next } = await searchParams;
  return (
    <CardPage>
      <h1>You are signed in</h1>
      <p>To keep your account yours alone, we signed it out on every other device. This happens only once for your address.</p>
      <p>If you use Route Sept on another device, sign in there again. What you wrote there stays on it.</p>
      <Link href={safeNext(typeof next === "string" ? next : null)} prefetch={false} className="btn">
        Continue
      </Link>
    </CardPage>
  );
}
