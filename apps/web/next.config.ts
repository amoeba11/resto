import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@resto/ui",
    "@resto/shared",
    "@resto/db",
    "@resto/domain",
    "@resto/guardrails",
    "@resto/integrations",
    "@resto/agents",
  ],
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
