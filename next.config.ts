import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
