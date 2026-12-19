// 印地语游戏页：只给有印地语文案的自研游戏生成
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getGame } from "@/data/games";
import GamePageView from "@/components/GamePageView";
import { gameMetadata, hasHindi, hindiGames } from "@/lib/seo";

export const dynamicParams = false;
export function generateStaticParams() { return hindiGames().map((game) => ({ slug: game.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params; const game = getGame(slug); if (!game || !hasHindi(game)) return {};
  return gameMetadata(game, "hi");
}

export default async function HindiGamePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const game = getGame(slug); if (!game || !hasHindi(game)) notFound();
  return <GamePageView game={game} lang="hi" />;
}
