/**
 * pnpm --filter @khelo/game-shaadi sim [章数=14] [种子数=5]
 *
 * 让机器人按“每天打开 3 次（8 点 / 14 点 / 20 点）、每次把体力花完”的节奏玩，看每章要几天。
 * 不付费：只用系统送的工具（升级 / 章末 / 每日给的魔法棒、闹钟），不用 Sun 道具。
 * 操作耗时按真人估：点生成器 0.5 秒、合成 0.9 秒、交订单 2.5 秒、装修 4 秒；
 * 生成器冷却时有体力就在游戏里等（等待时间也算进“在线分钟”）。
 *
 * 结论（20 个种子平均，详表在 README.md；改了数值重新跑一遍，把两处都更新）：
 * - 第 1 章：第一次打开就能做完 8 件，约 21 分钟、点 220 下生成器（开局 100 体力 + 前三次升级回满）。
 * - 第 2 章 1.2 天；第 3–7 章每章 1.4–1.9 天（4–6 次打开，每章点 730–930 下）；第一季约 9–10 天。
 * - 第二季每章 1.6–1.9 天，第三季 1.8–2.1 天，之后星价封顶，稳定在 2 天出头。
 * - 卡死 0 次，机器人没有被迫卖过东西。付费道具（体力瓶 / 直接完成装修）只是加速。
 */
import { botStep } from '../src/logic/bot';
import { ShaadiGame } from '../src/logic/game';
import { chapterNumber } from '../src/logic/story';

const CHAPTERS = Number(process.argv[2] ?? 14);
const SEEDS = Number(process.argv[3] ?? 5);

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const OPEN_HOURS = [8, 14, 20];
/** 一次打开最多玩多久（毫秒）：再长就当他关了 */
const SESSION_MAX = 45 * 60_000;
const COST_MS: Record<string, number> = {
  tap: 500,
  merge: 900,
  deliver: 2500,
  decorate: 4000,
  sell: 800,
  collect: 600,
  inbox: 800,
  wand: 1500,
  clock: 1500,
};

interface Row {
  chapter: number;
  days: number;
  opens: number;
  minutes: number;
  taps: number;
  merges: number;
  orders: number;
  level: number;
  firstOpenDone: number;
}

const dayStr = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function run(seed: number) {
  const t0 = Date.UTC(2026, 0, 1, OPEN_HOURS[0]!);
  let now = t0;
  const game = ShaadiGame.create(seed, now);
  const rows: Row[] = [];
  let stuck = 0;
  let sold = 0;
  let opens = 0;
  let playMs = 0;
  let mark = { days: OPEN_HOURS[0]! / 24, opens: 0, playMs: 0, taps: 0, merges: 0, orders: 0 };
  /** 第一次打开结束时第 1 章做完了几件 */
  let firstOpenDone = -1;

  for (let day = 0; day < 400 && rows.length < CHAPTERS; day++) {
    for (const h of OPEN_HOURS) {
      if (rows.length >= CHAPTERS) break;
      now = Date.UTC(2026, 0, 1 + day, h);
      opens++;
      game.tick(now);
      game.syncDay(dayStr(now));
      game.claimDaily(dayStr(now));
      const start = now;
      for (let guard = 0; guard < 200000 && now - start < SESSION_MAX; guard++) {
        const before = chapterNumber(game.story);
        const step = botStep(game, now);
        if (game.isStuck()) stuck++;
        if (step.kind === 'idle') break;
        if (step.kind === 'wait') {
          if (game.energy < 1) break;
          now = Math.max(now + 1000, step.until);
          game.tick(now);
          continue;
        }
        if (step.kind === 'sell') sold++;
        now += COST_MS[step.kind] ?? 500;
        const after = chapterNumber(game.story);
        if (after !== before) {
          const totalPlay = playMs + (now - start);
          rows.push({
            chapter: before,
            days: day + (now - Date.UTC(2026, 0, 1 + day)) / DAY - mark.days,
            opens: opens - mark.opens,
            minutes: (totalPlay - mark.playMs) / 60000,
            taps: game.stats.taps - mark.taps,
            merges: game.stats.merges - mark.merges,
            orders: game.stats.delivered - mark.orders,
            level: game.level,
            firstOpenDone,
          });
          mark = {
            days: day + (now - Date.UTC(2026, 0, 1 + day)) / DAY,
            opens,
            playMs: totalPlay,
            taps: game.stats.taps,
            merges: game.stats.merges,
            orders: game.stats.delivered,
          };
          if (rows.length >= CHAPTERS) break;
        }
      }
      // 小任务做完就领
      game.questList().forEach((q, i) => q.done && !q.claimed && game.claimQuest(i));
      if (game.canClaimQuestBonus()) game.claimQuestBonus();
      playMs += now - start;
      if (firstOpenDone < 0) {
        firstOpenDone = game.story.chapter > 1 ? 8 : game.story.task;
        for (const r of rows) r.firstOpenDone = firstOpenDone;
      }
    }
  }
  return { rows, stuck, sold, game, firstOpenDone, firstOpenMin: 0 };
}

const t0 = Date.now();
const all = Array.from({ length: SEEDS }, (_, i) => run(1000 + i * 7919));
const avg = (f: (r: Row) => number, ch: number) => {
  const xs = all.map((a) => a.rows[ch]).filter((r): r is Row => !!r);
  return xs.reduce((s, r) => s + f(r), 0) / Math.max(1, xs.length);
};
console.log(`seeds=${SEEDS}  (每天打开 3 次，不付费)`);
console.log('chapter  days  opens  minutes   taps  merges  orders  level');
for (let ch = 0; ch < CHAPTERS; ch++) {
  const n = ch + 1;
  const label = n <= 7 ? `S1-${n}` : `S${Math.floor(ch / 7) + 1}-${(ch % 7) + 1}`;
  console.log(
    `${label.padEnd(7)} ${avg((r) => r.days, ch)
      .toFixed(2)
      .padStart(5)} ${avg((r) => r.opens, ch)
      .toFixed(1)
      .padStart(6)} ${avg((r) => r.minutes, ch)
      .toFixed(0)
      .padStart(8)} ${avg((r) => r.taps, ch)
      .toFixed(0)
      .padStart(6)} ${avg((r) => r.merges, ch)
      .toFixed(0)
      .padStart(7)} ${avg((r) => r.orders, ch)
      .toFixed(0)
      .padStart(7)} ${avg((r) => r.level, ch)
      .toFixed(1)
      .padStart(6)}`,
  );
}
const first = all.reduce((s, a) => s + a.firstOpenDone, 0) / all.length;
console.log(`第一次打开（不等体力回复）做完第 1 章 ${first.toFixed(1)} / 8 件`);
console.log(
  `卡死次数 ${all.reduce((s, a) => s + a.stuck, 0)}（必须是 0）  被迫卖掉 ${(
    all.reduce((s, a) => s + a.sold, 0) / all.length
  ).toFixed(0)} 件/档  总点击 ${(
    all.reduce((s, a) => s + a.game.stats.taps + a.game.stats.merges, 0) / all.length
  ).toFixed(0)}`,
);
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
