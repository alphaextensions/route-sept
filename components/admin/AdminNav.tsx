"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const pages = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/learners", label: "Learners" },
  { href: "/admin/requests", label: "Requests" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/content", label: "Content" },
  { href: "/admin/audit", label: "Audit" },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Staff pages" className="-mx-2 grid grid-cols-3 border-b-2 border-line pb-2 sm:flex">
      {pages.map(({ href, label }) => {
        const below = href !== "/admin" && path.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            prefetch={false} // each one reads everybody's data
            aria-current={path === href ? "page" : below ? "true" : undefined}
            className="inline-flex min-h-11 items-center justify-center rounded-xl px-3.5 font-bold hover:bg-soft aria-[current]:bg-soft aria-[current]:text-spruce aria-[current]:underline aria-[current]:decoration-3 aria-[current]:underline-offset-6"
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
