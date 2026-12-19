/**
 * 模拟玩家，用来调砖的血量。每回合试一圈角度，各用少量弹珠快速推演，
 * 挑“打掉的血最多、离发射线近的砖优先”的那个；会带一点手抖。
 */
import { makeRng } from '../../../_kit/src/td';
import { COLS, Field, MIN_ANGLE, ROWS } from './field';
import { MAX_STAGE, makeStage } from './stage';

const PROBE_BALLS = 5;

function hpWeighted(f: Field) {
  let s = 0;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const b = f.grid[r]![c];
      if (b && (b.kind === 'brick' || b.kind === 'bomb'))
        s += b.hp * (1 + r * 0.35) + f.power * 2 * (1 + r);
    }
  return s;
}

export function botAngle(f: Field, noise: () => number, angles = 14): number {
  let best = Math.PI / 2;
  let bestV = -Infinity;
  const before = hpWeighted(f);
  const scale = f.ballCount / Math.min(PROBE_BALLS, f.ballCount);
  for (let i = 0; i < angles; i++) {
    const a = MIN_ANGLE + ((Math.PI - 2 * MIN_ANGLE) * (i + 0.5)) / angles;
    const p = f.clone();
    p.ballCount = Math.min(PROBE_BALLS, f.ballCount);
    p.power = f.power * scale;
    const start = p.ballCount;
    p.runTurn(a);
    const v = before - hpWeighted(p) + (p.ballCount - start) * f.power * 6;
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
