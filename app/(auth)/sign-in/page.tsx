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
    <main className="card-page">
      <SignInForm next={safeNext(typeof next === "string" ? next : null)} expired={expired !== undefined} />
    </main>
  );
}
