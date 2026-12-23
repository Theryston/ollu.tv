import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

const withNextIntl = createNextIntlPlugin();

const apiUrl = process.env.NEXT_PUBLIC_API_URL;
if (apiUrl !== undefined) {
  const url = URL.parse(apiUrl);
  if (!url || !/^https?:\/\//i.test(apiUrl) || url.username || url.password || /[?#]/.test(apiUrl)) {
    throw new Error("Set NEXT_PUBLIC_API_URL to an HTTP(S) base URL without credentials, query, or fragment.");
  }
}

const lan = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_LAN_IP;
const nextConfig: NextConfig = {
  allowedDevOrigins: lan ? [lan] : undefined,
  // The floating development badge can cover the logo and call controls on phones.
  devIndicators: false,
  transpilePackages: ["@ollu/contracts"],
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default withNextIntl(nextConfig);
