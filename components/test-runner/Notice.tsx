import Link from "next/link";
import type { Notice as Reason } from "./attempt-session";

/** Signing in comes back to the test. */
export function SignInAgain() {
  return (
    <Link href={`/sign-in?next=${encodeURIComponent("/practice/listening")}`} className="link">
      Sign in again
    </Link>
  );
}

const FAULT = "Something went wrong on our side. Your answers are safe on this device.";
const messages: Record<Reason, string> = {
  server: FAULT,
  rejected: FAULT,
  unreachable: "No connection right now. Your answers are safe on this device and will be sent when it returns.",
  "signed-out": "You are signed out. Your answers are safe on this device.",
  "other-account": "Another account is signed in now. Your answers are safe on this device: sign in with the account you started with.",
};
export const noticeText = (notice: Reason | null) => (notice ? messages[notice] : "");

/** Says why the server doesn't have the answers yet, and offers sign-in when that is the reason. */
export function Notice({ notice, children }: { notice: Reason | null; children?: string }) {
  if (!notice) return null;
  return (
    <div className="note">
      <p>{children ?? messages[notice]}</p>
      {(notice === "signed-out" || notice === "other-account") && (
        <div className="flex flex-wrap gap-x-5">
          <SignInAgain />
          {/* A full load, which asks the server who is signed in. */}
          {notice === "other-account" && (
            <a href="/practice/listening" className="link">
              Continue with the account that is signed in
            </a>
          )}
        </div>
      )}
    </div>
  );
}
