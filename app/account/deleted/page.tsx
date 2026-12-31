import type { Metadata } from "next";
import Link from "next/link";
import { CardPage } from "@/components/CardPage";
import { Goodbye } from "./Goodbye";

export const metadata: Metadata = { title: "Account deleted · Route Sept" };

export default function DeletedPage() {
  return (
    <CardPage>
      <Goodbye />
      <p>Everything you stored with us is gone, also from this device. Thank you for learning here, and good luck with your French.</p>
      <Link href="/" className="btn">
        Go to the home page
      </Link>
    </CardPage>
  );
}
