import type { Metadata } from "next";
import "./globals.css";
import Header from "@/components/Header";
export const metadata: Metadata = { title:"Play India — Mobile Games", description:"Quick, free mobile-first games made for players in India.", manifest:"/manifest.json" };
export default function RootLayout({ children }:{children:React.ReactNode}) { return <html lang="en"><body><Header />{children}</body></html>; }
