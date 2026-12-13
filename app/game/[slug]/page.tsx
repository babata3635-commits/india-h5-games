import { notFound } from "next/navigation";
import Link from "next/link";
import { getGame, games } from "@/data/games";
import GameRenderer from "@/components/GameRenderer";
import GameHero from "@/components/GameHero";
import GameInfoFaq from "@/components/GameInfoFaq";
import ItemBar from "@/components/ItemBar";
import FullscreenButton from "@/components/FullscreenButton";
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
    <main className="mx-auto max-w-6xl px-3 pb-16 pt-5 sm:px-6">
      <PlayTimer />
      <Link href="/" className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#8f83a8] hover:text-white">← All games</Link>
      <GameHero game={game} />

      <div className="mt-5"><ItemBar /></div>

      <div id="play" className="mt-5 scroll-mt-24 rounded-3xl border border-[#29233a] bg-[#120d19] p-3 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="text-xs font-black uppercase tracking-widest text-[#8f83a8]">Live stage</div>
          <FullscreenButton />
        </div>
        <div className="mb-3 grid min-h-[54px] place-items-center rounded-xl border border-dashed border-white/20 text-xs text-white/45">Google AdSense / H5 Games Ads Slot</div>
        <div className="overflow-hidden rounded-2xl bg-black">
          <GameRenderer component={game.component} iframeUrl={game.iframeUrl} title={game.title} />
        </div>
        <div className="mt-4"><PlayProgress /></div>
      </div>

      <GameInfoFaq game={game} />
    </main>
  );
}
