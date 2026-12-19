import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getGame, allGames as games } from "@/data/games";
import GamePageView from "@/components/GamePageView";
import { gameMetadata } from "@/lib/seo";

export function generateStaticParams() { return games.map((game) => ({ slug: game.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params; const game = getGame(slug); if (!game) return {};
  return gameMetadata(game, "en");
}

export default async function GamePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const game = getGame(slug); if (!game) notFound();
  return <GamePageView game={game} lang="en" />;
}
