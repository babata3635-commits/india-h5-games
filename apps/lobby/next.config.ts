import type { NextConfig } from "next";
import retired from "./data/retired.json";
import paused from "./data/paused.json";
const nextConfig: NextConfig = {
  reactStrictMode: true,
  assetPrefix: process.env.BENCH_ASSET_PREFIX || undefined,
  poweredByHeader: false,
  // 阳光 SDK 以 TypeScript 源码形式从 workspace 引入
  transpilePackages: ["@khelo/sun-sdk", "@khelo/sun-vip"],
  // lint 统一在仓库根目录跑（pnpm lint）
  eslint: { ignoreDuringBuilds: true },
  // 已下架的游戏和已删除的外接游戏（data/retired.json）：旧网址永久跳回首页
  async redirects() {
    const keepDemo = process.env.NEXT_PUBLIC_DEMO_GAME === "on";
    return [...retired.games, ...retired.external].filter((slug) => !(keepDemo && slug === "sun-runner")).flatMap((slug) => [
      { source: `/game/${slug}`, destination: "/", permanent: true },
      { source: `/hi/game/${slug}`, destination: "/hi", permanent: true },
    ]).concat(
      // 暂时下架（data/paused.json）：临时跳转，恢复后浏览器不会还记着跳首页
      paused.games.flatMap((slug) => [
        { source: `/game/${slug}`, destination: "/", permanent: false },
        { source: `/hi/game/${slug}`, destination: "/hi", permanent: false },
      ]),
      // 充值关闭时没有充值页：旧链接临时跳到个人中心（兑换 Game Key 的按钮在那里）。打开 NEXT_PUBLIC_PAY_ENABLED 就恢复
      process.env.NEXT_PUBLIC_PAY_ENABLED === "true" ? [] : [{ source: "/recharge", destination: "/profile", permanent: false }],
    );
  },
};
export default nextConfig;
