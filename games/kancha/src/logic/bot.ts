/**
 * 模拟玩家，用来调砖和 Boss 的血量。每回合试一圈角度，各用少量弹珠快速推演，
 * 挑“打掉的血最多、离发射线近的优先、Boss 掉血多、捡到道具多”的那个；会带一点手抖。
 * 攒着的道具（火焰 / 穿透 / 冰冻 / 爆破）在瞄准前由 botItem 决定用不用：一回合最多用一个，
 * 每种用完要等几回合（模拟 UI 上 8–20 秒的冷却）。
 */
import { makeRng } from '../../../_kit/src/td';
import { COLS, Field, ITEM_KINDS, MIN_ANGLE, ROWS, isTarget, type ItemKind } from './field';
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

/** 用完之后要再等几回合才能用（UI 冷却 火焰 8s / 穿透 12s / 冰冻 15s / 爆破 20s ≈ 1 / 2 / 2 / 3 回合）。 */
export const ITEM_CD: Record<ItemKind, number> = { fire: 1, pierce: 2, freeze: 2, blast: 3 };
export type Cooldowns = Record<ItemKind, number>;
export const newCooldowns = (): Cooldowns => ({ fire: 0, pierce: 0, freeze: 0, blast: 0 });

const stockSum = (f: Field) => ITEM_KINDS.reduce((s, k) => s + f.stock[k], 0);

/** 爆破炸哪儿最值：吃掉的血按离发射线远近加权，Boss 只算一次。 */
function bestBlast(f: Field) {
  const dmg = f.blastPower();
  let best = { r: -1, c: -1, v: 0, eaten: 0, low: false };
  for (let r = 0; r < ROWS - 1; r++)
    for (let c = 0; c < COLS; c++) {
      let v = 0;
      let eaten = 0;
      let low = false;
      let boss = false;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          const b = f.grid[rr]?.[cc];
          if (!b) continue;
          if (b.kind === 'boss') {
            if (boss || !f.boss || f.boss.immune > 0) continue;
            boss = true;
            const e = Math.min(f.boss.hp, dmg);
            eaten += e;
            v += e * (e >= f.boss.hp ? 1000 : 1.2);
            continue;
          }
          if (!isTarget(b) || b.phased) continue;
          const e = Math.min(b.hp, dmg);
          const w = b.kind === 'mob' ? (MOB_W[b.mob ?? ''] ?? 1) : b.kind === 'alarm' ? 1.5 : 1;
          const near = 1 + rr * 0.35 + (rr >= ROWS - 3 ? (rr - (ROWS - 4)) * 1.5 : 0);
          eaten += e;
          v += e * near * w + (e >= b.hp ? dmg * 0.3 * near : 0);
          if (rr >= ROWS - 3) low = true;
        }
      if (v > best.v) best = { r, c, v, eaten, low };
    }
  return { ...best, dmg };
}

/**
 * 瞄准前决定用不用道具（最多一个），直接在 f 上 useItem。返回用了哪个（没用返回 null）。
 * cd：每种道具还要等几回合；用了会写回去，调用方每回合结束后各减 1（botPlay 里做了）。
 */
export function botItem(f: Field, cd: Cooldowns): ItemKind | null {
  if (f.state !== 'aim') return null;
  const ok = (k: ItemKind) => cd[k] <= 0 && f.canUse(k);
  const used = (k: ItemKind) => {
    cd[k] = ITEM_CD[k] + 1;
    return k;
  };
  const low = f.lowestRow();
  const danger = low >= ROWS - 3; // 最低的东西离发射线不到两行
  let hp = 0;
  let count = 0;
  for (const row of f.grid)
    for (const b of row)
      if (isTarget(b)) {
        hp += b.hp;
        count++;
      }
  const shot = f.ballCount * f.power;

  if (ok('blast')) {
    const b = bestBlast(f);
    const kills = f.boss !== null && b.dmg >= f.boss.hp && b.v >= 1000;
    // 危险时炸最低的那一片；平时要炸得够本（吃掉 1.5 份以上的伤害）才用；能炸死 Boss 直接用
    if (b.r >= 0 && (kills || (danger && b.low) || b.eaten >= b.dmg * 1.5)) {
      if (f.useItem('blast', b.r, b.c)) return used('blast');
    }
  }
  if (ok('freeze')) {
    const B = f.boss;
    const urgent = low >= ROWS - 2 || (danger && (!!B?.rage || f.queue.length > 0));
    if (urgent && f.useItem('freeze')) return used('freeze');
  }
  // 血厚的时候开火焰；Boss 关打 Boss 全靠它
  if (ok('fire')) {
    const bossOpen = !!f.boss && f.boss.immune <= 0;
    if ((bossOpen || hp >= shot * 3) && f.useItem('fire')) return used('fire');
  }
  // 砖多又厚的时候穿透（Boss 弹珠照样弹，Boss 关只在小怪多时用）
  if (ok('pierce')) {
    if (count >= (f.boss ? 10 : 6) && hp >= shot * 3 && f.useItem('pierce')) return used('pierce');
  }
  return null;
}

export function botAngle(f: Field, noise: () => number, angles = 14): number {
  let best = Math.PI / 2;
  let bestV = -Infinity;
  const unit = f.power;
  const before = threat(f, unit);
  const probe = Math.min(PROBE_BALLS, f.ballCount);
  const scale = f.ballCount / probe;
  const bossHp = f.boss?.hp ?? 0;
  const stock = stockSum(f);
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
    // 捡到能攒的道具
    v += (stockSum(p) - stock) * f.power * f.ballCount * 1.5;
    if (p.state === 'won') v += 1e9;
    if (p.state === 'lost') v -= 1e9;
    if (v > bestV) {
      bestV = v;
      best = a;
    }
  }
  return best + (noise() - 0.5) * 0.05;
}

/** 打一回合：先看要不要用道具，再挑角度打出去；顺手把冷却各减 1。 */
export function botTurn(f: Field, noise: () => number, cd: Cooldowns, angles = 14) {
  botItem(f, cd);
  if (f.state === 'aim') f.runTurn(botAngle(f, noise, angles));
  for (const k of ITEM_KINDS) if (cd[k] > 0) cd[k]--;
}

export function botPlay(n: number, attempt: number, maxTurns = 80) {
  const f = new Field(makeStage(n));
  const noise = makeRng(n * 131 + attempt).next;
  const cd = newCooldowns();
  while (f.state === 'aim' && f.turn < maxTurns) botTurn(f, noise, cd);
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
