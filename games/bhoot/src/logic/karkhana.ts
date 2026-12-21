/**
 * Karkhana（局外工坊）：金币升级 4 条线，曲线复用 _kit/td.ts（每级价格 ×1.15、威力 ×1.1，
 * 第 n 关首通金币 ≈ 这时候升一级的价格）。全是纯函数，存档结构就是 td.ts 的 TdSave（levels 长度 4），
 * 渲染层用 _kit 的 loadJSON / saveJSON 存。
 *
 * - tope   炮威力：单发伤害 ×1.1/级（指数线，跟敌人血量对着涨）
 * - tez    射速：+1.5%/级，30 级封顶（+45%）
 * - deewar 墙血：×1.1/级（指数线，跟敌人啃墙伤害对着涨）
 * - taleem 学艺：经验 +2%/级，30 级封顶（+60%）；5 级起开局先选 1 张卡，25 级起选 2 张
 */
import {
  UP_MAX,
  buyUpgrade,
  settleStage,
  stageGold,
  upCost,
  upMult,
  type TdSave,
} from '../../../_kit/src/td';
import type { Loadout } from './world';

export type LineId = 'tope' | 'tez' | 'deewar' | 'taleem';
export interface LineDef {
  id: LineId;
  name: string;
  max: number;
  desc: string;
}
/** 顺序 = 存档 levels 的下标。图标帧名建议 `kk_<id>`，文案键 `bhoot.kk.<id>`。 */
export const LINES: readonly LineDef[] = [
  { id: 'tope', name: 'Tope', max: UP_MAX, desc: '炮威力 ×1.1 / 级' },
  { id: 'tez', name: 'Tez Haath', max: 30, desc: '射速 +1.5% / 级' },
  { id: 'deewar', name: 'Deewar', max: UP_MAX, desc: '墙血 ×1.1 / 级' },
  { id: 'taleem', name: 'Taleem', max: 30, desc: '经验 +2% / 级；5 级、25 级各多一张开局卡' },
];
export const LINE_INDEX: Record<LineId, number> = { tope: 0, tez: 1, deewar: 2, taleem: 3 };
export const START_PICK_AT = [5, 25] as const;

export type BhootSave = TdSave;
export const newBhootSave = (): BhootSave => ({
  gold: 0,
  levels: LINES.map(() => 0),
  cleared: 0,
  stars: [],
  bestWave: 0,
});
/** 读出来的存档可能缺字段 / 是旧的：补齐。 */
export function fixSave(raw: Partial<BhootSave> | null | undefined): BhootSave {
  const s = newBhootSave();
  if (!raw || typeof raw !== 'object') return s;
  s.gold = Math.max(0, Math.floor(Number(raw.gold) || 0));
  s.cleared = Math.max(0, Math.floor(Number(raw.cleared) || 0));
  s.bestWave = Math.max(0, Math.floor(Number(raw.bestWave) || 0));
  if (Array.isArray(raw.stars)) s.stars = raw.stars.map((v) => Number(v) || 0);
  if (Array.isArray(raw.levels))
    s.levels = LINES.map((l, i) =>
      Math.max(0, Math.min(l.max, Math.floor(Number(raw.levels![i]) || 0))),
    );
  return s;
}

export const lineLevel = (save: BhootSave, id: LineId) => save.levels[LINE_INDEX[id]] ?? 0;
/** 这条线升下一级的价格；满级返回 Infinity。 */
export function lineCost(save: BhootSave, id: LineId) {
  const u = lineLevel(save, id);
  return u >= LINES[LINE_INDEX[id]]!.max ? Infinity : upCost(u);
}
export const canBuy = (save: BhootSave, id: LineId) => save.gold >= lineCost(save, id);
/** 买一级，成功返回 true（会改 save）。 */
export function buyLine(save: BhootSave, id: LineId) {
  if (!canBuy(save, id)) return false;
  return buyUpgrade(save, LINE_INDEX[id]);
}

/** 各条线在某一级的效果数值（给界面显示“现在 → 下一级”）。 */
export function lineValue(id: LineId, u: number) {
  switch (id) {
    case 'tope':
    case 'deewar':
      return upMult(u);
    case 'tez':
      return 1 + 0.015 * Math.min(u, 30);
    case 'taleem':
      return 1 + 0.02 * Math.min(u, 30);
  }
}
export const startPicksAt = (u: number) => START_PICK_AT.filter((v) => u >= v).length;

/** 存档 → 带进对局的加成。 */
export function loadoutOf(save: BhootSave): Loadout {
  const t = lineLevel(save, 'taleem');
  return {
    dmg: lineValue('tope', lineLevel(save, 'tope')),
    rate: lineValue('tez', lineLevel(save, 'tez')),
    wall: lineValue('deewar', lineLevel(save, 'deewar')),
    xp: lineValue('taleem', t),
    startPicks: startPicksAt(t),
  };
}

/**
 * 结算一局（会改 save）：过关首通给 stageGold(n)，重打给 30%，失败按进度给 15%。
 * 返回这次拿到的金币。progress = world.progress()。
 */
export function settle(
  save: BhootSave,
  stage: number,
  won: boolean,
  stars: number,
  progress: number,
) {
  return settleStage(save, stage, won, stars, progress);
}

/** 把金币花掉：每次买最便宜的那条（平手按 LINES 的顺序）。返回买了几级。bot 和“一键升级”用。 */
export function autoBuy(save: BhootSave) {
  let n = 0;
  for (;;) {
    let best: LineId | null = null;
    let cost = Infinity;
    for (const l of LINES) {
      const c = lineCost(save, l.id);
      if (c < cost) {
        cost = c;
        best = l.id;
      }
    }
    if (!best || !buyLine(save, best)) return n;
    n++;
  }
}

/** “按正常收益升级”的标准存档：1..n-1 关各首通一次、金币全花在最便宜的线上。 */
const PAR: number[][] = [];
function buildPar() {
  const s = newBhootSave();
  PAR[1] = [...s.levels];
  for (let n = 1; n < 999; n++) {
    s.gold += stageGold(n);
    autoBuy(s);
    PAR[n + 1] = [...s.levels];
  }
}
/** 打第 n 关时标准玩家的工坊等级。 */
export function parLevels(n: number): number[] {
  if (!PAR.length) buildPar();
  return PAR[Math.max(1, Math.min(999, Math.floor(n)))]!;
}
/** 标准玩家打第 n 关时的加成。 */
export function parLoadout(n: number): Loadout {
  const s = newBhootSave();
  s.levels = [...parLevels(n)];
  return loadoutOf(s);
}
