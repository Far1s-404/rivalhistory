import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hide the Next dev-tools badge: it overlapped the sidebar sign-out button.
  devIndicators: false,
  async redirects() {
    return [{ source: "/dashboard/pricing", destination: "/dashboard/products", permanent: false }];
  },
  serverExternalPackages: [
    "@electric-sql/pglite",
    "playwright",
    "bullmq",
    "ioredis",
    "nodemailer",
    "postgres",
  ],
};

export default nextConfig;
