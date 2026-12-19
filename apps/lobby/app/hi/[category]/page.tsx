// 印地语分类落地页：/hi/cricket-games …
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import CategoryPageView from "@/components/CategoryPageView";
import { CATEGORY_PAGES, categoryBySlug } from "@/lib/categories";
import { categoryMetadata } from "@/lib/seo";

export const dynamicParams = false;
export function generateStaticParams() { return CATEGORY_PAGES.map((c) => ({ category: c.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const cp = categoryBySlug((await params).category); return cp ? categoryMetadata(cp, "hi") : {};
}

export default async function HindiCategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const cp = categoryBySlug((await params).category); if (!cp) notFound();
  return <CategoryPageView cp={cp} lang="hi" />;
}
