import type { Metadata, Viewport } from "next";
import "./globals.css";
import Providers from "@/components/Providers";
import PortalHeader from "@/components/PortalHeader";
import SiteFooter from "@/components/SiteFooter";
import { APP_SHELL_CSS, APP_SHELL_SCRIPT } from "@/lib/app-shell";
import { INSTALL_CAPTURE_SCRIPT } from "@/lib/install";
import IdleCalm from "@/components/IdleCalm";
import { XMAS_SCRIPT } from "@/lib/xmas";
import { EARLY_PROMO_SCRIPT } from "@/lib/early-promo";
import { DEFAULT_OG_IMAGE, HOME_META, SITE_NAME, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: HOME_META.en.title, template: "%s | SunQQ" },
  description: HOME_META.en.description,
  manifest: "/manifest.json",
  applicationName: SITE_NAME,
  // 浏览器标签页图标 = 阳光符号。Safari 不认 SVG 图标，所以同时给 ico/png。
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
  openGraph: { siteName: SITE_NAME, type: "website", locale: "en_IN", images: [{ url: DEFAULT_OG_IMAGE, alt: SITE_NAME }] },
  twitter: { card: "summary_large_image" },
  // Search Console / Bing 的 HTML 验证码（可选，推荐用 DNS 验证）：在 Pages 环境变量里填
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } : undefined,
  },
};
export const viewport: Viewport = { themeColor: "#0c1530", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-app 由下面的内联脚本在渲染前设上（安卓 App 里），所以 html 上要允许属性和服务端不一致
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APP_SHELL_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: XMAS_SCRIPT }} />
        {/* 抢跑：先拿后台配置、先让 Meta 像素发出 PageView（见 lib/early-promo.ts） */}
        {EARLY_PROMO_SCRIPT && <script dangerouslySetInnerHTML={{ __html: EARLY_PROMO_SCRIPT }} />}
        <style dangerouslySetInnerHTML={{ __html: APP_SHELL_CSS }} />
      </head>
      <body className="bg-[#0c1530]">
        <Providers>
          <PortalHeader />
          {children}
          <SiteFooter />
        </Providers>
        <IdleCalm />
      </body>
    </html>
  );
}
