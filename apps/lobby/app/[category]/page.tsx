// 分类落地页：/cricket-games、/ludo-games …（列表见 lib/categories.ts）
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import CategoryPageView from "@/components/CategoryPageView";
import { CATEGORY_PAGES, categoryBySlug } from "@/lib/categories";
import { categoryMetadata } from "@/lib/seo";

export const dynamicParams = false;
export function generateStaticParams() { return CATEGORY_PAGES.map((c) => ({ category: c.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const cp = categoryBySlug((await params).category); return cp ? categoryMetadata(cp, "en") : {};
}

export default async function CategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const cp = categoryBySlug((await params).category); if (!cp) notFound();
  return <CategoryPageView cp={cp} lang="en" />;
}
