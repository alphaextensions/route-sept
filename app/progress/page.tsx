import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { signOut } from "./actions";

export const metadata: Metadata = { title: "Your progress · Route Sept" };

export default async function ProgressPage() {
  const user = await requireUser();
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Your progress</h1>
      <p className="break-words">Signed in as {user.email}</p>
      <form action={signOut}>
        <button type="submit" className="min-h-11 rounded border border-current px-4">
          Sign out
        </button>
      </form>
    </main>
  );
}
