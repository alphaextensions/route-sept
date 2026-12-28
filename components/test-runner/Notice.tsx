import Link from "next/link";
import type { SessionState } from "./attempt-session";

/** Signing in comes back to the test. */
export function SignInAgain() {
  return (
    <Link href={`/sign-in?next=${encodeURIComponent("/practice/listening")}`} className="link">
      Sign in again
    </Link>
  );
}

const messages = {
  unreachable: "No connection right now. Your answers are safe on this device and will be sent when it returns.",
  "signed-out": "You are signed out. Your answers are safe on this device.",
  missing: "Another account is signed in now. Your answers are safe on this device: sign in with the account you started with.",
};
export const noticeText = (notice: SessionState["notice"]) => (notice ? messages[notice] : "");

/** Says why the server doesn't have the answers yet, and offers sign-in when that is the reason. */
export function Notice({ notice, children }: { notice: SessionState["notice"]; children?: string }) {
  if (!notice) return null;
  return (
    <div className="note">
      <p>{children ?? messages[notice]}</p>
      {notice !== "unreachable" && <SignInAgain />}
    </div>
  );
}
