import Link from "next/link";

/** There is only one set of questions so far, and its answers have just been explained. */
export function RepeatTest({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <Link href="/practice/listening" className="btn">
          Take the same test again
        </Link>
        {children}
      </div>
      <p className="text-sm text-pretty text-muted">
        It has the same questions, and you have seen the answers, so a repeat will look better than your real level.
      </p>
    </div>
  );
}
