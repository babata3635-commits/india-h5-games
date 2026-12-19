import type { Metadata, Viewport } from "next";
import "./globals.css";
import Providers from "@/components/Providers";
import PortalHeader from "@/components/PortalHeader";
import SiteFooter from "@/components/SiteFooter";
import { DEFAULT_OG_IMAGE, HOME_META, SITE_NAME, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: HOME_META.en.title, template: "%s | KHELO24" },
  description: HOME_META.en.description,
  manifest: "/manifest.json",
  applicationName: SITE_NAME,
  icons: { icon: "/icons/icon.svg" },
  formatDetection: { telephone: false },
  openGraph: { siteName: SITE_NAME, type: "website", locale: "en_IN", images: [{ url: DEFAULT_OG_IMAGE, alt: SITE_NAME }] },
  twitter: { card: "summary_large_image" },
  // Search Console / Bing 的 HTML 验证码（可选，推荐用 DNS 验证）：在 Pages 环境变量里填
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } : undefined,
  },
};
export const viewport: Viewport = { themeColor: "#0f0b15", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-[#0f0b15]">
        <Providers>
          <PortalHeader />
          {children}
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
