import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The sign-in link's address holds its one-time token: never pass it to another site. Not
  // "no-referrer", which would also make the browser send "Origin: null" with the button's POST.
  headers: async () => [{ source: "/auth/callback", headers: [{ key: "Referrer-Policy", value: "same-origin" }] }],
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
