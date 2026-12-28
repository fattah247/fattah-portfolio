import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  devIndicators: false,
  // Next's own list of link readers misses Telegram's and others, which then find no tags in the head.
  htmlLimitedBots: /.*/,
};

export default nextConfig;
