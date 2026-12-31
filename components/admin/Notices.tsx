"use client";

import { usePathname } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";

const Tell = createContext<(text: string) => void>(() => {});
/** Says what an action did. The form may be gone by then, so the message stands outside of the page's content. */
export const useTell = () => use(Tell);

export function Notices({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [notice, setNotice] = useState<{ text: string; path: string } | null>(null);
  const message = useRef<HTMLParagraphElement>(null);
  // The button that was pressed may be gone, and the focus with it. Moving it here also reads the message out.
  useEffect(() => message.current?.focus({ preventScroll: true }), [notice]);
  return (
    <Tell value={(text) => setNotice({ text, path })}>
      {notice?.path === path && (
        <div className="sticky top-3 z-10 flex items-center justify-between gap-4 rounded-xl border-2 border-spruce bg-background py-1 pr-2 pl-4">
          <p ref={message} tabIndex={-1} className="py-2 font-bold">
            {notice.text}
          </p>
          <button type="button" onClick={() => setNotice(null)} className="link shrink-0 cursor-pointer px-2">
            Close
          </button>
        </div>
      )}
      {children}
    </Tell>
  );
}
