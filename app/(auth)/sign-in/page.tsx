import type { Metadata } from "next";
import { safeNext } from "@/lib/next-path";
import { SignInForm } from "./SignInForm";

export async function generateMetadata({ searchParams }: PageProps<"/sign-in">): Promise<Metadata> {
  const { expired } = await searchParams;
  return { title: `${expired === undefined ? "Sign in" : "This link has expired"} · Route Sept` };
}

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { next, expired } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6">
      <SignInForm next={safeNext(typeof next === "string" ? next : null)} expired={expired !== undefined} />
    </main>
  );
}
