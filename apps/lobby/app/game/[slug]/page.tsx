import { notFound } from "next/navigation";
import Link from "next/link";
import { getGame, allGames as games } from "@/data/games";
import GameStage from "@/components/GameStage";
import GameInfoBlock from "@/components/GameInfoBlock";
import PlayProgress from "@/components/PlayProgress";
import PlayTimer from "@/components/PlayTimer";
import type { Metadata } from "next";

export function generateStaticParams() { return games.map((game) => ({ slug: game.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params; const game = getGame(slug); if (!game) return {};
  const baseTitle = `Play ${game.title} Online Free in India | No Download`;
  const description = `Play ${game.title} online free on mobile in India. No download needed — enjoy a fast ${game.category.toLowerCase()} game on Android and share your score with friends.`;
  return { title: baseTitle, description, keywords: [game.title, "play free online game no download", "mobile games India", `${game.category} games online`, "free games for Android India"], openGraph: { title: baseTitle, description, type: "website" } };
}

export default async function GamePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const game = getGame(slug); if (!game) notFound();
  return (
    <main className="mx-auto max-w-6xl px-3 pb-16 sm:px-6">
      <PlayTimer />

      {/* First screen: items bar + stage — playable without scrolling.
          Everything else (back link, copy, poster, actions, FAQ) sits below. */}
      <GameStage game={game} />

      {/* Below the stage: back link, actions, poster, copy, FAQ */}
      <div className="mx-auto max-w-6xl pt-2">
        <Link href="/" className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#8f83a8] hover:text-white">← All games</Link>
      </div>
      <GameInfoBlock game={game} />

      <div className="mx-auto mt-5 max-w-6xl"><PlayProgress /></div>
    </main>
  );
}
