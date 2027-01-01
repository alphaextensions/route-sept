import type { Metadata } from "next";
import { operator } from "@/lib/operator";
import { PrivacyPolicy } from "./PrivacyPolicy";

export const metadata: Metadata = {
  title: "Privacy · Route Sept",
  description: "What Route Sept stores about you, who can see it, and how to download or delete it.",
};

export default function PrivacyPage() {
  return <PrivacyPolicy operator={operator} />;
}
