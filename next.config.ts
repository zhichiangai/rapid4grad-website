import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.RAPID_TOOLS_PREVIEW==="1"?".next-ops":process.env.RAPID_SIMPLE_PREVIEW==="1"?".next-simple":".next",
};

export default nextConfig;
