import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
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
