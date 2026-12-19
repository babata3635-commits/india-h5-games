import type { Metadata } from "next";

// 账号相关的私人页面，不进搜索索引
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
