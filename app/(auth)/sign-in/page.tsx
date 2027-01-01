import type { Metadata } from "next";
import { CardPage } from "@/components/CardPage";
import { safeNext } from "@/lib/next-path";
import { SignInForm } from "./SignInForm";

/** Why a link didn't sign in, as app/auth/confirm puts it in the address. */
const whatBroke = ({ expired, failed }: { expired?: unknown; failed?: unknown }) => (expired !== undefined ? "old" : failed !== undefined ? "fault" : undefined);

/** What has become of a password, when a link failed on our side. */
const lostIn = (failed: unknown) => (["not-set", "unsure", "removed"] as const).find((why) => why === failed);

export async function generateMetadata({ searchParams }: PageProps<"/sign-in">): Promise<Metadata> {
  const broken = whatBroke(await searchParams);
  return { title: `${broken === undefined ? "Sign in" : broken === "old" ? "This link did not work" : "We couldn’t sign you in"} · Route Sept` };
}

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const query = await searchParams;
  return (
    <CardPage>
      <SignInForm next={safeNext(typeof query.next === "string" ? query.next : null)} broken={whatBroke(query)} lost={lostIn(query.failed)} saved={query.saved !== undefined} />
    </CardPage>
  );
}
