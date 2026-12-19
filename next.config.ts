import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sitio estático en `out/`, servido por Cloudflare sin servidor (ADR 0006). Por eso no se
  // usan `cacheComponents` ni `partialPrefetching`: la exportación estática no los admite.
  output: "export",
  // `pnpm dev:red`: el celular abre /letra por la IP de la PC en la red local (spec 0005).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
  experimental: {
    agentFeedback: true,
  },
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
