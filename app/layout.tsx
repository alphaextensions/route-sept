import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import { Disclaimer } from "@/components/Disclaimer";
import { SiteNav } from "@/components/SiteNav";
import { SESSION_COOKIE } from "@/lib/supabase/session-cookie";
import "./globals.css";

const heading = localFont({
  src: "../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2",
  weight: "400 900",
  variable: "--font-schibsted",
});
const text = localFont({
  src: "../node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2",
  weight: "200 800",
  variable: "--font-atkinson",
});

export const metadata: Metadata = {
  title: "Route Sept",
  description: "Preparation for TCF Canada.",
  // Until launch, like app/robots.ts.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1719" },
  ],
};

/** Runs before the first paint, so that the links of a signed-in learner don't jump in. */
const markSignedIn = `if(${SESSION_COOKIE}.test(document.cookie))document.documentElement.setAttribute("data-signed-in","")`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script below changes this element before React sees it.
    <html lang="en" suppressHydrationWarning className={`${heading.variable} ${text.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: markSignedIn }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <header className="site-header flex items-center justify-between gap-4 border-b border-line px-5">
          <Link href="/" className="inline-flex min-h-16 items-center gap-2.5 font-display text-xl font-extrabold">
            {/* A compass whose north is NCLC 7. */}
            <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
              <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M16 4 20 16H12Z" fill="var(--maple)" />
              <path d="M16 28 12 16h8Z" fill="currentColor" />
            </svg>
            Route Sept
          </Link>
          {/* Shown on the landing page only. */}
          <nav aria-label="On this page" className="landing-nav">
            <a href="#inside">What you get</a>
            <a href="#scores">Score compass</a>
            <a href="#course">The course</a>
            <a href="#questions">Questions</a>
          </nav>
          <div className="flex items-center gap-5">
            <SiteNav />
            <Link href="/start" className="btn landing-start">
              Take the test
            </Link>
          </div>
        </header>
        {children}
        <Disclaimer />
      </body>
    </html>
  );
}
