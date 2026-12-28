"use client";

import { Disclaimer } from "@/components/Disclaimer";
import ErrorPage from "./error";
import "./globals.css";

/** Shown when the layout itself fails, so it replaces the whole page. The error itself is never shown. */
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans">
        <title>Something went wrong · Route Sept</title>
        <ErrorPage {...props} />
        <Disclaimer />
      </body>
    </html>
  );
}
