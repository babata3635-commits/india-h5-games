import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // 阳光 SDK 以 TypeScript 源码形式从 workspace 引入
  transpilePackages: ["@khelo/sun-sdk", "@khelo/sun-rounds", "@khelo/sun-vip"],
  // lint 统一在仓库根目录跑（pnpm lint）
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
