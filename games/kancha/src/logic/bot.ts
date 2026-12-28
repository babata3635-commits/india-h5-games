/**
 * 模拟玩家，用来调砖和 Boss 的血量。每回合试一圈角度，各用少量弹珠快速推演，
 * 挑“打掉的血最多、离发射线近的优先、Boss 掉血多、捡到道具多”的那个；会带一点手抖。
 */
import { makeRng } from '../../../_kit/src/td';
import { COLS, Field, MIN_ANGLE, ROWS, isTarget } from './field';
import { MAX_STAGE, makeStage } from './stage';

const PROBE_BALLS = 5;
/** 每种小怪有多想先打掉它（会往下跳的、会生砖的、会回血的更急）。 */
const MOB_W: Record<string, number> = {
  walker: 1.1,
  shield: 1.3,
  splitter: 1.1,
  healer: 1.5,
  spawner: 1.6,
  hopper: 1.8,
  ghost: 1.2,
  splitlet: 1,
};

/** 场上的威胁有多大：血量按离发射线的远近加权，再加上每块东西本身的分量。 */
function threat(f: Field, unit: number) {
  let s = 0;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const b = f.grid[r]![c];
      if (!isTarget(b)) continue;
      const w = b.kind === 'mob' ? (MOB_W[b.mob ?? ''] ?? 1) : b.kind === 'alarm' ? 1.5 : 1;
      // 越靠近发射线越要命：最下面两行权重陡增
      const near = 1 + r * 0.35 + (r >= ROWS - 3 ? (r - (ROWS - 4)) * 1.5 : 0);
      s += (b.hp * near + unit * 2 * (1 + r)) * w;
    }
  return s;
}

export function botAngle(f: Field, noise: () => number, angles = 14): number {
  let best = Math.PI / 2;
  let bestV = -Infinity;
  const unit = f.power;
  const before = threat(f, unit);
  const probe = Math.min(PROBE_BALLS, f.ballCount);
  const scale = f.ballCount / probe;
  const bossHp = f.boss?.hp ?? 0;
  for (let i = 0; i < angles; i++) {
    const a = MIN_ANGLE + ((Math.PI - 2 * MIN_ANGLE) * (i + 0.5)) / angles;
    const p = f.clone();
    p.ballCount = probe;
    p.power = f.power * scale;
    // 井能吞的颗数也按比例缩，不然 5 颗试探弹全被吞了
    for (const row of p.grid)
      for (const b of row) if (b?.kind === 'well') b.hp = Math.max(1, Math.round(b.hp / scale));
    const start = p.ballCount;
    p.runTurn(a);
    let v = before - threat(p, unit) + (p.ballCount - start) * f.power * 6;
    if (f.boss) v += (bossHp - (p.boss?.hp ?? 0)) * 1.2;
    if (p.fx.fire || p.fx.pierce) v += f.power * f.ballCount * 1.5;
    if (p.state === 'won') v += 1e9;
    if (p.state === 'lost') v -= 1e9;
    if (v > bestV) {
      bestV = v;
      best = a;
    }
  }
  return best + (noise() - 0.5) * 0.05;
}

export function botPlay(n: number, attempt: number, maxTurns = 80) {
  const f = new Field(makeStage(n));
  const noise = makeRng(n * 131 + attempt).next;
  while (f.state === 'aim' && f.turn < maxTurns) f.runTurn(botAngle(f, noise));
  return f;
}

export function botCampaign(from = 1, to = MAX_STAGE, every = 1, maxTries = 12) {
  const rows: { stage: number; attempts: number; stars: number; turns: number; won: boolean }[] =
    [];
  for (let n = from; n <= to; n += every) {
    let attempts = 0;
    let f: Field;
    do {
      attempts++;
      f = botPlay(n, attempts);
    } while (f.state !== 'won' && attempts < maxTries);
    rows.push({ stage: n, attempts, stars: f.stars(), turns: f.turn, won: f.state === 'won' });
  }
  return rows;
}
