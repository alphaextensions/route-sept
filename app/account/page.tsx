import type { Metadata } from "next";
import Link from "next/link";
import { SIGN_IN_BY_LINK } from "@/lib/sign-in-by-link";
import { signOut } from "@/app/progress/actions";
import { getSettings } from "@/lib/account/service";
import { isStaff } from "@/lib/admin/staff";
import { requireUser, verifiedUser } from "@/lib/auth";
import { hasPassword } from "@/lib/chosen-password";
import { PASSWORD_PATH } from "@/lib/password-path";
import { PremiumDay, RequestStatus } from "@/components/course/RequestStatus";
import { getAccess } from "@/lib/course/requests";
import { DeleteAccount } from "./DeleteAccount";
import { PasswordSaved } from "./PasswordSaved";
import { SettingsForm } from "./SettingsForm";

export const metadata: Metadata = { title: "Your account · Route Sept" };

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const user = await requireUser();
  const [{ testDate, dailyMinutes, extraTime }, access, staff] = await Promise.all([getSettings(user.id), getAccess(user.id), isStaff(user.id)]);
  const { download, password: saved } = await searchParams;
  const password = hasPassword((await verifiedUser())!);
  const section = "grid justify-items-start gap-4 border-t-2 border-line pt-6";
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-5 py-10">
      <div className="flex flex-wrap items-center justify-between gap-x-6">
        <h1 className="text-4xl sm:text-5xl">Your account</h1>
        {staff && (
          <Link href="/admin" prefetch={false} className="link">
            Admin
          </Link>
        )}
      </div>

      <section aria-labelledby="plan" className="panel grid gap-5 p-6 sm:p-8">
        <h2 id="plan" className="text-2xl">
          Your plan
        </h2>
        <SettingsForm
          learner={user.id}
          testDate={testDate ?? ""}
          dailyMinutes={dailyMinutes === null ? "" : String(dailyMinutes)}
          extraTime={extraTime === null ? "" : String(extraTime)}
        />
      </section>

      <section aria-labelledby="access" className={section}>
        <h2 id="access" className="text-2xl">
          Your access
        </h2>
        {access.state === "premium" ? (
          <p>
            You have <strong>premium</strong> until <PremiumDay iso={access.until} />. The
            whole course is open to you.
          </p>
        ) : (
          <>
            <p>You have free access: the first module of the course, the initial test and the listening test.</p>
            <RequestStatus access={access} />
            <Link href="/pricing" prefetch={false} className="btn btn-quiet max-sm:w-full">
              See what premium adds
            </Link>
          </>
        )}
      </section>

      <section aria-labelledby="sign-in" className={section}>
        <h2 id="sign-in" className="text-2xl">
          Signing in
        </h2>
        <p className="max-w-full break-words">
          You sign in with <strong>{user.email}</strong> and{" "}
          {SIGN_IN_BY_LINK
            ? password ? "your password, or with a link that we email you." : "a link that we email you. You have no password yet."
            : password ? "your password." : "a password. You have no password yet, so choose one before you sign out."}{" "}
          You can be signed in on several devices.
        </p>
        {saved === "saved" && <PasswordSaved />}
        <Link href={PASSWORD_PATH} prefetch={false} className="btn btn-quiet max-sm:w-full">
          {password ? "Change your password" : "Choose a password"}
        </Link>
        <form action={signOut} className="max-sm:w-full">
          <button type="submit" className="btn btn-quiet max-sm:w-full">
            Sign out on this device
          </button>
        </form>
        <p className="text-sm text-muted">
          Texts you wrote stay in this browser after you sign out. On a shared computer, clear this site’s data in the browser’s settings too.
        </p>
      </section>

      <section aria-labelledby="data" className={section}>
        <h2 id="data" className="text-2xl">
          Your data
        </h2>
        <p>
          Download your work in one file: your settings, access, progress, texts, phrases, test results, requests and reports. Not in it are
          our records of what staff did, such as giving you access, and the answers of a test that is still running. Recordings never leave
          your device.
        </p>
        {download === "failed" && (
          <p role="alert" className="note">
            We couldn’t prepare the file just now. Please try again in a moment.
          </p>
        )}
        {/* A file, not a page. */}
        <a href="/api/account/export" className="btn btn-quiet max-sm:w-full">
          Download my data
        </a>
        <h3 className="mt-4 font-display text-xl font-extrabold">Delete your account</h3>
        <p>
          This deletes everything we store for you, for good. Download your data first if you want to keep it. What stays is a record of what
          our staff did, such as giving you access, under a number and without your name or email. Our sign-in service keeps a security
          log of its own, which can hold your email address.
        </p>
        <DeleteAccount learner={user.id} />
      </section>
    </main>
  );
}
