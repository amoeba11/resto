import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@resto/ui", "@resto/shared"],
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
