"use client";

/** Shown when a page fails on the server. The error itself is never shown. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Something went wrong on our side. Please try again.</h1>
      <button type="button" onClick={() => retry()} className="min-h-11 rounded border border-current px-4">
        Try again
      </button>
    </main>
  );
}
