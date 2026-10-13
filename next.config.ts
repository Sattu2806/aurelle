import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the showroom is per-visitor (bag, orders, concierge), so pages render on request
  images: { formats: ["image/avif", "image/webp"] },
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
