import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The sign-in link's address holds its one-time token.
  headers: async () => [{ source: "/auth/callback", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] }],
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
