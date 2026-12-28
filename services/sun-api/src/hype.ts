import { AVATARS } from './accounts';
import { levelCapOf, type HypeSettings, type RecordGame } from './settings';

/**
 * 人气展示用的记录榜虚拟玩家（后台「人气展示」里单独开关，默认关；用户 2026-12-23 定要放）。
 * - 只在读榜时混进前 N 名显示；不建账号、不写 game_bests，记录榜本来就不发奖。
 * - 每款游戏的名单固定（按游戏 id 做种子），成绩只涨不跌，约 45 天慢慢涨到目标值。
 * - 目标值留在游戏实际上限的 85% 以内，真实玩家打得过；同成绩时真实玩家排前面。
 */
const NAMES = [
  'Aarav',
  'Vivaan',
  'Aditya',
  'Arjun',
  'Rohan',
  'Kabir',
  'Ishaan',
  'Reyansh',
  'Sai',
  'Krish',
  'Ananya',
  'Diya',
  'Saanvi',
  'Priya',
  'Aadhya',
  'Kavya',
  'Meera',
  'Riya',
  'Neha',
  'Pooja',
  'Rahul',
  'Vikram',
  'Sandeep',
  'Manish',
  'Deepak',
  'Suresh',
  'Amit',
  'Ravi',
  'Karan',
  'Nikhil',
  'Harpreet',
  'Gurpreet',
  'Sneha',
  'Lakshmi',
  'Arnav',
  'Yash',
  'Dev',
  'Tanvi',
  'Ayaan',
  'Zoya',
];
const SUFFIX = ['', '', '', '07', '_king', '99', '.raj', 'xx', '21', '_pro', '777', '_boss'];

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export type RecordBot = {
  /** 999 开头的 8 位 ID：真实玩家的 ID 不会分到这一段（见 player-id.ts） */
  playerId: string;
  name: string;
  avatar: string;
  level: number;
  value: number;
  bio: string;
  balance: number;
};

/** 虚拟玩家专用的玩家 ID 段 */
export const BOT_ID_PREFIX = '999';

const BIOS = [
  'Cricket lover 🏏 | Chakka every evening',
  'Top 3 or nothing 😎',
  'Mumbai ✨ playing after office',
  'Ludo king of my gully 👑',
  'Sun collector ☀️',
  'Weekend warrior 🎮',
  'Delhi | rank grind',
  'Bas ek game aur…',
  'Jaipur ❤️ Rangoli Blocks addict',
  'Play hard, sleep less',
  '',
  '',
];

/** 第一名最终能到多少（level = 关卡，score = 分数，time = 毫秒）。没列的闯关游戏用后台填的最高关。 */
const TOP_VALUE: Record<
  string,
  { level?: number; score?: number; time?: number; timeSpread?: number }
> = {
  jet: { score: 21_000 }, // 无尽模式打约 10 分钟
  sadak: { time: 58_300, timeSpread: 0.3 }, // 第 1 关赛道，自动玩最快 56.8 秒；大家差距只有几秒
  carrom: { level: 10, time: 215_000 }, // 段位 1–12；用时是困难档经典局
  shaadi: { level: 6 }, // 第一季 7 章
  bhoot: { level: 25 }, // 30 关
  chakka: { level: 51, score: 140 }, // 60 关；分数是一局的得分
  rang: { level: 25 },
  diya: { level: 25 },
  match3: { level: 78 },
  blocks: { score: 26_000 },
};
const DEFAULT_TOP_SCORE = 5_000;
const DEFAULT_TOP_TIME = 300_000;

const DAY = 86_400_000;
const START = Date.UTC(2026, 11, 22, 18, 30); // 印度时间 2026-12-23 0 点
const GROW_DAYS = 45;

/** 某款游戏此刻的虚拟玩家，按成绩从高到低。 */
export function recordBots(
  h: Pick<HypeSettings, 'recordBots' | 'recordTopLevel'>,
  game: RecordGame,
  now: number,
): RecordBot[] {
  const n = Math.max(0, Math.min(10, h.recordBots));
  let seed = 17;
  for (const ch of game.id) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
  const r = rng(seed);
  for (let i = 0; i < 5; i++) r(); // 种子相近时前几个数也相近，跳过
  const fixed = TOP_VALUE[game.id]?.[game.by];
  const rawTop =
    game.by === 'score'
      ? (fixed ?? DEFAULT_TOP_SCORE)
      : game.by === 'time'
        ? (fixed ?? DEFAULT_TOP_TIME)
        : fixed
          ? Math.min(fixed, h.recordTopLevel)
          : h.recordTopLevel * (0.7 + r() * 0.3);
  // 关卡封顶的榜（LEVEL_CAPS）：虚拟玩家也不超过封顶值
  const cap = levelCapOf(game);
  const top = cap ? Math.min(rawTop, cap) : rawTop;
  // 用时的差距有多大：1 = 最慢的接近最快的两倍
  const spread = TOP_VALUE[game.id]?.timeSpread ?? 1;
  const grow = Math.min(1, Math.max(0, (now - START) / (GROW_DAYS * DAY)));
  const names = new Set<string>();
  const ids = new Set<string>();
  const bots: RecordBot[] = [];
  while (bots.length < n) {
    const i = bots.length;
    let base = '';
    do base = NAMES[Math.floor(r() * NAMES.length)]!;
    while (names.has(base));
    names.add(base);
    let playerId = '';
    do playerId = BOT_ID_PREFIX + String(Math.floor(r() * 100_000)).padStart(5, '0');
    while (ids.has(playerId));
    ids.add(playerId);
    const share = Math.max(0.12, 1 - i * 0.1 - r() * 0.06);
    // 每人起点不同，成绩只涨不跌
    const start = 0.4 + r() * 0.25;
    bots.push({
      playerId,
      name: base + SUFFIX[Math.floor(r() * SUFFIX.length)]!,
      avatar: AVATARS[Math.floor(r() * AVATARS.length)]!,
      // 军衔跟成绩大致对得上：2 到 7 级
      level: Math.max(2, Math.min(7, Math.round(1 + share * 5 + r()))),
      value:
        game.by === 'time'
          ? // 用时只会越来越短：从目标的 1.2–1.4 倍左右慢慢降到目标
            Math.round(
              top * (1 + (1 - share) * spread) * (1 + (1 - start) * 0.65 * spread * (1 - grow)),
            )
          : Math.max(1, Math.floor(top * share * (start + (1 - start) * grow))),
      bio: BIOS[Math.floor(r() * BIOS.length)]!,
      balance: Math.round((20_000 + r() * 400_000) / 100) * 100,
    });
  }
  return bots.sort((a, b) => (game.by === 'time' ? a.value - b.value : b.value - a.value));
}
