import type { Metadata } from "next";
import "./globals.css";
import DarkHeader from "@/components/DarkHeader";
export const metadata: Metadata = { title:"Play India — Dark H5 Games", description:"Play premium H5 games free on mobile in India.", manifest:"/manifest.json", themeColor:"#0f0b15" };
export default function RootLayout({ children }:{children:React.ReactNode}) { return <html lang="en"><body><DarkHeader />{children}</body></html>; }
