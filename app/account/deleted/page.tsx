import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CardPage } from "@/components/CardPage";
import { DELETED_COOKIE } from "@/lib/account/settings";
import { Goodbye } from "./Goodbye";

export const metadata: Metadata = { title: "Account deleted · Route Sept" };

/** Only for who has just deleted an account: `deleteMyAccount` leaves a cookie for it. */
export default async function DeletedPage() {
  const learner = (await cookies()).get(DELETED_COOKIE)?.value;
  if (!learner) redirect("/account");
  return (
    <CardPage>
      <Goodbye learner={learner} />
      <p>Your work is gone, also from this device. Thank you for learning here, and good luck with your French.</p>
      <Link href="/" className="btn">
        Go to the home page
      </Link>
    </CardPage>
  );
}
