import type { Metadata } from "next";
import { operator } from "@/lib/operator";
import { TermsOfUse } from "./TermsOfUse";

export const metadata: Metadata = {
  title: "Terms · Route Sept",
  description: "The terms for using Route Sept: what it is, what it can’t promise, and what we ask of you.",
};

export default function TermsPage() {
  return <TermsOfUse operator={operator} />;
}
