import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { signOut } from "./actions";

export const metadata: Metadata = { title: "Your progress · Route Sept" };

export default async function ProgressPage() {
  const user = await requireUser();
  return (
    <main className="card-page">
      <h1>Your progress</h1>
      <p className="break-words">Signed in as {user.email}</p>
      <form action={signOut}>
        <button type="submit" className="btn btn-quiet">
          Sign out
        </button>
      </form>
    </main>
  );
}
