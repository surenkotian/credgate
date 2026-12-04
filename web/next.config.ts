import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Keep the app simple for a dynamic AI API route (no Cache Components).
  turbopack: {
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;