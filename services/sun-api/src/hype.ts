import { rankLevelFor } from '@khelo/sun-vip';
import { AVATARS } from './accounts';
import type { HypeSettings } from './settings';

/**
 * 人气展示用的排行榜虚拟玩家（后台「人气展示」里单独开关，默认关）。
 * - 只在读榜时混进前八里显示；不建账号、不写账本，也不参加结算（settlePeriod 只看真实账本），
 *   所以奖励 Key 只发给真实玩家：真实玩家按真实名次领奖。
 * - 同一周期内名字、头像、等级固定（按周期起点做种子），消耗数随周期过去的时间平滑上涨，
 *   同一时刻所有人看到的一样。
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

export type HypeBot = {
  /** 999 开头的 8 位 ID：真实玩家的 ID 不会分到这一段（见 player-id.ts） */
  playerId: string;
  name: string;
  avatar: string;
  level: number;
  spent: number;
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
  'Delhi | VIP grind',
  'Bas ek game aur…',
  'Jaipur ❤️ Rangoli Blocks addict',
  'Play hard, sleep less',
  '',
  '',
];

/**
 * 某个周期此刻的虚拟玩家。period = day | week；since/length = 周期起点和长度（毫秒）。
 * 第一名大约在周期结束时到 topSpend（周榜 ×4），后面依次递减。
 */
export function hypeBots(
  h: Pick<HypeSettings, 'leaderboardBots' | 'leaderboardTopDay'>,
  period: 'day' | 'week',
  since: number,
  length: number,
  now: number,
): HypeBot[] {
  const n = Math.max(0, Math.min(8, h.leaderboardBots));
  if (n === 0) return [];
  const r = rng(Math.floor(since / 60_000) * 31 + (period === 'week' ? 7 : 3));
  const top = h.leaderboardTopDay * (period === 'week' ? 4 : 1);
  // 周期开头不是 0，晚上涨得快一点
  const p = Math.min(1, Math.max(0, (now - since) / length));
  const progress = 0.12 + 0.88 * Math.pow(p, 0.85);
  const used = new Set<string>();
  const bots: HypeBot[] = [];
  for (let i = 0; i < n; i++) {
    let base = '';
    do base = NAMES[Math.floor(r() * NAMES.length)]!;
    while (used.has(base));
    used.add(base);
    const name = base + SUFFIX[Math.floor(r() * SUFFIX.length)]!;
    const share = Math.max(0.08, 1 - i * 0.14 - r() * 0.08);
    // 每人涨的节奏略不同，名次在周期内会有交替
    const wobble = 1 + (r() - 0.5) * 0.16 * Math.sin(p * Math.PI * (2 + i));
    const spent = Math.round((top * share * progress * wobble) / 100) * 100;
    // 等级按 VIP 门槛从累计消耗推出来：累计 = 本周期最终消耗 × 1.5–12 倍（整个周期内不变，
    // 而且总比本周期已消耗多），所以等级和榜上的消耗对得上
    const lifetime = top * share * 1.1 * (1.5 + r() * 10.5);
    bots.push({
      playerId: BOT_ID_PREFIX + String(Math.floor(r() * 100_000)).padStart(5, '0'),
      bio: BIOS[Math.floor(r() * BIOS.length)]!,
      balance: Math.round((20_000 + r() * 2_500_000) / 100) * 100,
      name,
      avatar: AVATARS[Math.floor(r() * AVATARS.length)]!,
      // 每花 1000 阳光 10 经验（economy.xpPer1000 的默认值）
      level: rankLevelFor(lifetime / 100),
      spent: Math.max(100, spent),
    });
    if (bots.slice(0, -1).some((b) => b.playerId === bots[bots.length - 1]!.playerId)) bots.pop();
  }
  return bots;
}
