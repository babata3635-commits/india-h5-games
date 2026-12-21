/**
 * pnpm --filter @khelo/game-carrom difficulty [每组局数=40] [mode=classic]
 * 量“玩家 vs 各段位对手”的体验：玩家胜率、一局杆数、估算时长、比分是否咬得紧。
 * 玩家用两种机器人近似：casual（看线路、手有点抖，= sim.ts 的 human-like bot）和
 * beginner（第一次玩手机克朗棋：力度和角度都更抖、常看走眼）。
 * 时长估算：玩家每杆瞄准 4 秒 + 机器人每杆约 2.1 秒的动作 + 物理滚动的真实时间。
 */
import { type AiParams, SOLO_PARAMS, chooseShot } from '../src/logic/ai';
import { RANKS } from '../src/logic/career';
import { type AiLevel, type Mode, createMatch, placeStriker, playShot } from '../src/logic/rules';

const N = Number(process.argv[2] ?? 40);
const MODE = (process.argv[3] ?? 'classic') as Mode;
const HUMAN_AIM_S = 4;
const AI_TURN_S = 2.1;
/** 第 4 个参数 fixed = 不按比分调手感（对比旧版用）。 */
const ADAPT = process.argv[4] !== 'fixed';

const PLAYERS: Record<string, Partial<AiParams>> = {
  casual: { maxSims: 16, angleNoise: 0.028, powerNoise: 0.15, xNoise: 4, blunder: 0.2 },
  beginner: {
    maxSims: 8,
    angleNoise: 0.045,
    powerNoise: 0.22,
    xNoise: 8,
    blunder: 0.3,
    bank: false,
  },
};

interface Agg {
  win: number;
  shots: number;
  sec: number;
  margin: number;
  leadChanges: number;
  close: number;
}

function match(player: Partial<AiParams>, rival: AiLevel, seed: number, first: 0 | 1, agg: Agg) {
  const s = createMatch({
    mode: MODE,
    seed,
    first,
    seats: [
      { kind: 'ai', level: 'normal' },
      { kind: 'ai', level: rival },
    ],
  });
  let sec = 0;
  let leader = 0;
  while (s.phase !== 'over') {
    const me = s.turn === 0;
    const lead = s.players[1].bag.length - s.players[0].bag.length;
    const c = chooseShot(
      s,
      me ? 'normal' : rival,
      me
        ? { params: player, seed: s.shotNo }
        : ADAPT
          ? { seed: s.shotNo, lead, params: SOLO_PARAMS[rival] }
          : { seed: s.shotNo },
    );
    placeStriker(s, c.shot.x);
    playShot(s, c.shot, true);
    sec += (me ? HUMAN_AIM_S : AI_TURN_S) + s.board.step / 120;
    const d = Math.sign(s.players[0].bag.length - s.players[1].bag.length);
    if (d !== 0 && d !== leader) {
      if (leader !== 0) agg.leadChanges++;
      leader = d;
    }
    if (s.shotNo > 600) throw new Error('hung');
  }
  const w = s.winner === 0;
  agg.win += w ? 1 : 0;
  agg.shots += s.shotNo;
  agg.sec += sec;
  const loser = s.players[(w ? 1 : 0) as 0 | 1];
  const left = s.coins - loser.bag.length;
  agg.margin += left;
  if (left <= 2) agg.close++;
}

function run(name: string, player: Partial<AiParams>, rival: AiLevel) {
  const a: Agg = { win: 0, shots: 0, sec: 0, margin: 0, leadChanges: 0, close: 0 };
  for (let i = 0; i < N; i++) match(player, rival, 9100 + i * 7919, (i % 2) as 0 | 1, a);
  return a;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const t0 = Date.now();
const rivals = (process.argv[5]?.split(',') as AiLevel[] | undefined) ?? [
  ...new Set(RANKS.map((r) => r.rival)),
];
console.log(
  `mode ${MODE}, ${ADAPT ? 'adaptive' : 'fixed'} rival aim, ${N} matches each (player shoots first in half of them)`,
);
console.log(
  'player   rival    ranks        win   shots  minutes  loser-coins-left  close(≤2)  lead-changes',
);
for (const [pn, pp] of Object.entries(PLAYERS))
  for (const rv of rivals) {
    const ranks = RANKS.filter((r) => r.rival === rv).map((r) => r.id + 1);
    const a = run(pn, pp, rv);
    console.log(
      `${pn.padEnd(9)}${rv.padEnd(9)}${(ranks[0] + '-' + ranks[ranks.length - 1]).padEnd(13)}${pct(a.win / N).padStart(4)}  ${(a.shots / N).toFixed(1).padStart(5)}  ${(a.sec / N / 60).toFixed(1).padStart(7)}  ${(a.margin / N).toFixed(1).padStart(16)}  ${pct(a.close / N).padStart(9)}  ${(a.leadChanges / N).toFixed(1).padStart(12)}`,
    );
  }
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
