/** @type {import('next').NextConfig} */
const nextConfig = {
  // 静态导出，部署到 Cloudflare Pages（产物在 out/）
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ['@khelo/sun-sdk'],
  reactStrictMode: true,
  // lint 统一在仓库根目录跑（pnpm lint）
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
