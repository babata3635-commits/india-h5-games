import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // 阳光 SDK 以 TypeScript 源码形式从 workspace 引入
  transpilePackages: ["@khelo/sun-sdk", "@khelo/sun-rounds", "@khelo/sun-vip"],
  // lint 统一在仓库根目录跑（pnpm lint）
  eslint: { ignoreDuringBuilds: true },
  // 已下架的游戏（见 data/games.ts 的 RETIRED_SLUGS）：旧网址永久跳回首页
  async redirects() {
    if (process.env.NEXT_PUBLIC_DEMO_GAME === "on") return [];
    return ["sun-runner"].flatMap((slug) => [
      { source: `/game/${slug}`, destination: "/", permanent: true },
      { source: `/hi/game/${slug}`, destination: "/hi", permanent: true },
    ]);
  },
};
export default nextConfig;
