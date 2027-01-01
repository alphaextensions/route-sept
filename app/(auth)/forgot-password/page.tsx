import type { Metadata } from "next";
import { CardPage } from "@/components/CardPage";
import { safeNext } from "@/lib/next-path";
import { ForgotForm } from "./ForgotForm";

export const metadata: Metadata = { title: "Forgot your password? · Route Sept" };

export default async function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  const { next } = await searchParams;
  return (
    <CardPage>
      <ForgotForm next={safeNext(typeof next === "string" ? next : null)} />
    </CardPage>
  );
}
