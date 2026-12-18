import { PlayView } from '@/components/PlayView';
import { GAMES } from '@/lib/games';

export function generateStaticParams() {
  return GAMES.map((g) => ({ slug: g.slug }));
}

export const dynamicParams = false;

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PlayView slug={slug} />;
}
