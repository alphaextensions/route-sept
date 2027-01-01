import type { Metadata } from "next";
import { CardPage } from "@/components/CardPage";
import { safeNext } from "@/lib/next-path";
import { SignUpForm } from "./SignUpForm";

export const metadata: Metadata = { title: "Create an account · Route Sept" };

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const { next } = await searchParams;
  return (
    <CardPage>
      <SignUpForm next={safeNext(typeof next === "string" ? next : null)} />
    </CardPage>
  );
}
