import type { Metadata } from "next";
import Link from "next/link";
import { CardPage } from "@/components/CardPage";

export const metadata: Metadata = { title: "Page not found · Route Sept" };

export default function NotFound() {
  return (
    <CardPage>
      <h1>We couldn’t find that page</h1>
      <p>The address may be wrong, or the page may belong to another account.</p>
      <Link href="/" className="btn">
        Go to the home page
      </Link>
    </CardPage>
  );
}
