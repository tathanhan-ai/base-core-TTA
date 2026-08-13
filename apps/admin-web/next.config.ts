import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@internal/admin-kit",
    "@internal/api-client",
    "@internal/contracts",
    "@internal/platform-config",
    "@internal/web-auth",
  ],
};

export default nextConfig;
