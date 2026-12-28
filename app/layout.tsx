import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Link from "next/link";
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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${heading.variable} ${text.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="site-header border-b border-line px-5">
          <Link href="/" className="inline-flex min-h-16 items-center gap-2.5 font-display text-xl font-extrabold">
            {/* A compass whose north is NCLC 7. */}
            <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
              <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M16 4 20 16H12Z" fill="var(--maple)" />
              <path d="M16 28 12 16h8Z" fill="currentColor" />
            </svg>
            Route Sept
          </Link>
        </header>
        {children}
        <footer className="border-t border-line px-5 py-5 text-center text-sm text-muted">
          Independent. Not affiliated with France Éducation international or the Government of Canada. Not immigration
          advice.
        </footer>
      </body>
    </html>
  );
}
