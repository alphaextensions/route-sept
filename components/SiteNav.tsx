"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { hasSessionCookie } from "@/lib/supabase/session-cookie";

const pages = [
  { href: "/today", label: "Today", icon: "M5 5.5h14v14H5zM5 10h14M9 3v4M15 3v4M9.5 14.5l2 2 3.5-3.5" },
  { href: "/learn", label: "Course", icon: "M6 20V4M6 5h11l-2.5 3.5L17 12H6" },
  { href: "/review", label: "Review", icon: "M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 4v4h-4" },
  { href: "/progress", label: "Progress", icon: "M5 19v-5M12 19V9M19 19V5" },
  { href: "/account", label: "Account", icon: "M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5M5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5" },
];

/** `page`: this very page. `true`: a page below it, such as a lesson of the course. */
function currentOf(href: string, path: string): "page" | "true" | undefined {
  if (path === href) return "page";
  return path.startsWith(`${href}/`) ? "true" : undefined;
}

/**
 * The learner's pages: in the header, and on a phone in a bar at the bottom. Signed out, only the way to saved results shows.
 * Which of the two it is stands on <html>, set by a script in the layout before the page is painted, so that no page has to
 * wait for the server to know. This keeps it right when the learner signs out without a new page being loaded.
 */
export function SiteNav() {
  const path = usePathname();
  useEffect(() => {
    document.documentElement.toggleAttribute("data-signed-in", hasSessionCookie(document.cookie));
  }, [path]);
  return (
    <nav aria-label="Your pages" className="site-nav">
      {pages.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          prefetch={false} // on every page, and each needs a sign-in
          aria-current={currentOf(href, path)}
          aria-label={href === "/progress" ? "Your progress" : undefined}
          className="site-nav-link"
        >
          <span className="site-nav-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d={icon} />
            </svg>
          </span>
          {href === "/progress" && <span className="site-nav-your">Your progress</span>}
          <span className="site-nav-label">{label}</span>
        </Link>
      ))}
    </nav>
  );
}
