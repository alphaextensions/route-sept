"use client";

import { CardPage } from "@/components/CardPage";

/** Shown when a page fails on the server. The error itself is never shown. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <CardPage>
      <h1>Something went wrong on our side. Please try again.</h1>
      <button type="button" onClick={() => retry()} className="btn">
        Try again
      </button>
    </CardPage>
  );
}
