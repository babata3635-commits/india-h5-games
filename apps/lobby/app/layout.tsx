import type { Metadata, Viewport } from "next";
import "./globals.css";
import Providers from "@/components/Providers";
import PortalHeader from "@/components/PortalHeader";
import SiteFooter from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: { default: "KHELO24 — Play Free H5 Games in India", template: "%s | KHELO24" },
  description: "KHELO24: play free cricket, ludo, racing and puzzle H5 games on mobile in India. Earn Sun, redeem short-drama keys and top up with UPI.",
  manifest: "/manifest.json",
  applicationName: "KHELO24",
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
