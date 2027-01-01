import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // In development, Next.js would print what each form sends, passwords too.
  logging: { serverFunctions: false },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        // The rest of the policy needs a nonce for each visit: see proxy.ts, which doesn't run for plain files.
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        // Browsers ignore it on http, so also on localhost. Not for other names under this one: they may be somebody else's.
        { key: "Strict-Transport-Security", value: "max-age=63072000" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), payment=(), usb=()" },
      ],
    },
    // The sign-in link's address holds its one-time token: never pass it to another site. Not
    // "no-referrer", which would also make the browser send "Origin: null" with the button's POST.
    { source: "/auth/callback", headers: [{ key: "Referrer-Policy", value: "same-origin" }] },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
