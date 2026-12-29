import type { ReactNode } from "react";

/** A page with one short thing to say or ask, such as signing in or an error. */
export function CardPage({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">
      <div className="panel flex flex-col gap-4 p-6 sm:p-8">{children}</div>
    </main>
  );
}
