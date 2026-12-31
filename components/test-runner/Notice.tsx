import Link from "next/link";
import { useContext } from "react";
import type { Notice as Reason } from "./attempt-session";
import { PlaceContext } from "./place";

/** Signing in comes back to the test. */
export function SignInAgain() {
  const { home } = useContext(PlaceContext);
  return (
    <Link href={`/sign-in?next=${encodeURIComponent(home)}`} className="link">
      Sign in again
    </Link>
  );
}

const FAULT = "Something went wrong on our side. Your answers are safe on this device.";
const messages: Record<Reason, string> = {
  server: FAULT,
  rejected: FAULT,
  locked: FAULT, // Only lessons are locked, and they have their own words.
  unreachable: "No connection right now. Your answers are safe on this device and will be sent when it returns.",
  "too-many": "You have started 20 tests in the last 24 hours, which is the most we allow. Please come back later. Your results are kept under “Your progress”.",
  "signed-out": "You are signed out. Your answers are safe on this device.",
  missing: "We can’t find this test any more. The answers you gave are still on this device, but they can’t be scored.",
  "other-account": "Another account is signed in now. Your answers are safe on this device: sign in with the account you started with.",
};
export const noticeText = (notice: Reason | null) => (notice ? messages[notice] : "");

/** Says why the server doesn't have the answers yet, and offers the way on when there is one. */
export function Notice({ notice, children }: { notice: Reason | null; children?: string }) {
  const { home } = useContext(PlaceContext);
  if (!notice) return null;
  return (
    <div className="note">
      <p>{children ?? messages[notice]}</p>
      {(notice === "signed-out" || notice === "other-account") && (
        <div className="flex flex-wrap gap-x-5">
          <SignInAgain />
          {/* A full load, which asks the server who is signed in. */}
          {notice === "other-account" && (
            <a href={home} className="link">
              Continue with the account that is signed in
            </a>
          )}
        </div>
      )}
      {/* A full load, which finds no running test and offers to start one. */}
      {notice === "missing" && (
        <a href={home} className="link">
          Start a new test
        </a>
      )}
    </div>
  );
}
