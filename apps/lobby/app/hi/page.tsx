// 印地语首页：内容和首页一样，界面固定印地语（见 lib/i18n 的 /hi 路由语言）
import type { Metadata } from "next";
import HomePage from "@/components/HomePage";
import HomeAbout from "@/components/HomeAbout";
import { homeMetadata, siteJsonLd } from "@/lib/seo";

export const metadata: Metadata = homeMetadata("hi");

export default function HindiHome() {
  return (
    <>
      {siteJsonLd("hi").map((ld, i) => <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />)}
      <HomePage />
      <HomeAbout lang="hi" />
    </>
  );
}
