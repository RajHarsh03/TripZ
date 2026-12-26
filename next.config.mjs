const nextConfig = {
  // Keep Clerk's same-page rewrites on the original 127.0.0.1 origin.
  skipProxyUrlNormalize: true,
  devIndicators: false,
  async rewrites() {
    // Handle Clerk webhooks locally before forwarding unmatched API paths to Render.
    const origin = process.env.API_ORIGIN || "http://127.0.0.1:4010";
    return { fallback: [{ source: "/api/:path*", destination: origin + "/api/:path*" }] };
  },
  images: { unoptimized: true },
};
export default nextConfig;
