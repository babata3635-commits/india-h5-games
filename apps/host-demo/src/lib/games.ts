/**
 * 游戏注册表。新游戏上架：在这里加一条，并保证 games/<slug> 能 build 出 dist/。
 * gameId 必须和游戏里 SunSDK.init({ gameId }) 用的一致。
 */
export interface GameEntry {
  slug: string;
  gameId: string;
  title: string;
  tagline: { en: string; hi: string };
  cover: string;
  tags: string[];
  /** 本地开发时游戏 dev server 的地址；生产环境用 /games/<slug>/ */
  devUrl?: string;
  /** 这个游戏会用到的 Sun 道具（用于游戏页侧栏展示价格） */
  items: Array<'revive' | 'skip_level' | 'extra_moves' | 'hint' | 'reroll'>;
}

export const GAMES: GameEntry[] = [
  {
    slug: 'sun-runner-demo',
    gameId: 'sun-runner-demo',
    title: 'Sun Runner',
    tagline: {
      en: 'Dash through the bazaar, grab the suns, never stop.',
      hi: 'बाज़ार में दौड़ो, सूरज बटोरो, रुको मत।',
    },
    cover: '/covers/sun-runner-demo.svg',
    tags: ['runner', 'demo'],
    devUrl: 'http://localhost:5174/',
    items: ['revive'],
  },
];

export function findGame(slug: string) {
  return GAMES.find((g) => g.slug === slug);
}

/** 游戏 iframe 的地址。dev=true 且配置了 devUrl 时用 dev server。 */
export function gameUrl(
  game: GameEntry,
  opts: { dev: boolean; hostOrigin: string; lang: string },
): { url: string; origin: string } {
  const base =
    opts.dev && game.devUrl ? game.devUrl : `${opts.hostOrigin}/games/${game.slug}/index.html`;
  const u = new URL(base);
  u.searchParams.set('host', opts.hostOrigin);
  u.searchParams.set('lang', opts.lang);
  return { url: u.toString(), origin: u.origin };
}
