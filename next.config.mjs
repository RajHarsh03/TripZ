const nextConfig = {
  // Keep Clerk's same-page rewrites on the original 127.0.0.1 origin.
  skipProxyUrlNormalize: true,
  devIndicators: false,
  async rewrites(){return [{source:"/api/:path*",destination:(process.env.API_ORIGIN||"http://127.0.0.1:4010")+"/api/:path*"}]},
  images: { unoptimized: true },
};
export default nextConfig;
