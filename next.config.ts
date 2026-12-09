import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `pnpm dev:red`: el celular abre /letra por la IP de la PC en la red local (spec 0005).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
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
