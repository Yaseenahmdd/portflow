import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Memoises components at build time, so lists and charts re-render less.
  reactCompiler: true,
  experimental: {
    // Dashboard pages render per request once Supabase is on. Their content
    // comes from the browser, so reuse a visited or prefetched page for a few
    // minutes instead of waiting on the server at every tab switch.
    staleTimes: { dynamic: 300, static: 300 },
  },
  // ExcelJS's ZIP reader loads an optional S3 client only for remote archives.
  serverExternalPackages: ["unzipper"],
  async headers() {
    return [
      {
        // Stop other sites from framing the page that approves data access.
        source: "/oauth/consent",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
