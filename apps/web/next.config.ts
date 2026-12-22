import type { NextConfig } from "next";
const nextConfig:NextConfig={...(process.env.VERCEL==="1"?{}:{output:"standalone" as const}),async rewrites(){return [{source:"/api/v1/:path*",destination:(process.env.API_URL||"http://127.0.0.1:4000")+"/api/v1/:path*"}]}};
export default nextConfig;
