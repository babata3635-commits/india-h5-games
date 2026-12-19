import type { Metadata } from "next";
import HomePage from "@/components/HomePage";
import HomeAbout from "@/components/HomeAbout";
import { homeMetadata, siteJsonLd } from "@/lib/seo";

export const metadata: Metadata = homeMetadata("en");

export default function Page() {
  return (
    <>
      {siteJsonLd("en").map((ld, i) => <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />)}
      <HomePage />
      <HomeAbout lang="en" />
    </>
  );
}
