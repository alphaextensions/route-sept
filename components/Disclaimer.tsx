import Link from "next/link";

/** On every page. */
export function Disclaimer() {
  return (
    <footer className="site-footer border-t border-line px-5 py-7 text-sm text-muted">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-x-10 gap-y-2 text-center md:flex-row md:justify-between md:text-left">
        <p className="max-w-3xl">
          Independent. Not affiliated with France Éducation international or the Government of Canada. Not immigration advice.
        </p>
        <nav aria-label="Footer" className="footer-links flex shrink-0 flex-wrap justify-center gap-x-6">
          {/* On every page, and it needs a sign-in: not a request each time it comes into view. */}
          <Link href="/start" prefetch={false} className="link">
            Initial test
          </Link>
          <Link href="/pricing" prefetch={false} className="link">
            The course
          </Link>
          <Link href="/practice/listening" className="link">
            Listening test
          </Link>
          <Link href="/#scores" className="link">
            Score compass
          </Link>
        </nav>
      </div>
    </footer>
  );
}
