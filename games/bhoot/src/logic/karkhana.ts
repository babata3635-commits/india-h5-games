/**
 * Karkhana（局外工坊）：金币升级 4 条线。v2 按 30 关重新定价，不再用 _kit/td.ts 的 999 关曲线。
 * 全是纯函数；存档结构沿用 td.ts 的 TdSave（levels 长度 4），渲染层用 _kit 的 loadJSON / saveJSON 存。
 *
 * - tope   炮威力：单发伤害 ×1.06 / 级，40 级封顶（×10.3）
 * - tez    射速：+2% / 级，20 级封顶（+40%）
 * - deewar 墙血：×1.06 / 级，40 级封顶
 * - taleem 学艺：经验 +1.5% / 级，20 级封顶（+30%）；4 级起开局先选 1 张卡，12 级起选 2 张
 *
 * 定价：40 级的线每级 ×1.07，20 级的线每级 ×1.07²（所以四条线“花一样的钱走一样的进度”）。
 * 收益：第 n 关首通 stageGold(n) = 66 × 1.075^(n-1)；每多拿一颗新星 +15%；重打 25%；失败按进度 15%。
 * 一路正常打（每关首通、平均两星多）每关大约买得起 2–3 级，30 关打通时四条线合计 ≈ 65%（120 级里的 78 级上下）；
 * 剩下的三成多靠无尽（每撑过一段给一笔）和回头补三星。
 */
import type { TdSave } from '../../../_kit/src/td';
import type { Loadout } from './world';

/** 战役一共多少关（stage.ts 的 MAX_STAGE 就是它）。 */
export const STAGES = 30;

export type LineId = 'tope' | 'tez' | 'deewar' | 'taleem';
export interface LineDef {
  id: LineId;
  name: string;
  max: number;
  /** 每级价格的倍率。 */
  grow: number;
  desc: string;
}
export const COST_BASE = 40;
export const COST_GROW = 1.07;
/** 顺序 = 存档 levels 的下标。图标帧名 `kk_<id>`，文案键 `bhoot.kk.<id>`。 */
export const LINES: readonly LineDef[] = [
  { id: 'tope', name: 'Tope', max: 40, grow: COST_GROW, desc: '炮威力 ×1.06 / 级' },
  { id: 'tez', name: 'Tez Haath', max: 20, grow: COST_GROW ** 2, desc: '射速 +2% / 级' },
  { id: 'deewar', name: 'Deewar', max: 40, grow: COST_GROW, desc: '墙血 ×1.06 / 级' },
  {
    id: 'taleem',
    name: 'Taleem',
    max: 20,
    grow: COST_GROW ** 2,
    desc: '经验 +1.5% / 级；4 级、12 级各多一张开局卡',
  },
];
export const LINE_INDEX: Record<LineId, number> = { tope: 0, tez: 1, deewar: 2, taleem: 3 };
export const START_PICK_AT = [4, 12] as const;
/** 四条线加起来一共多少级。 */
export const TOTAL_LEVELS = LINES.reduce((s, l) => s + l.max, 0);

/** 第 n 关首通的金币。 */
export const GOLD_BASE = 66;
export const GOLD_GROW = 1.075;
export const stageGold = (n: number) =>
  Math.round(GOLD_BASE * GOLD_GROW ** (Math.max(1, Math.min(STAGES, n)) - 1));
/** 每多拿一颗新星（这一关以前没拿到过的）加多少。 */
export const STAR_SHARE = 0.15;
export const REPLAY_SHARE = 0.25;
export const FAIL_SHARE = 0.15;
/** 无尽：每撑过一段给 stageGold(已通过的最高关) 的这么多。 */
export const ENDLESS_SHARE = 0.2;

export type BhootSave = TdSave;
export const newBhootSave = (): BhootSave => ({
  gold: 0,
  levels: LINES.map(() => 0),
  cleared: 0,
  stars: [],
  bestWave: 0,
});
/** 读出来的存档可能缺字段 / 是旧的（v1 的等级会被压到新上限）：补齐。 */
export function fixSave(raw: Partial<BhootSave> | null | undefined): BhootSave {
  const s = newBhootSave();
  if (!raw || typeof raw !== 'object') return s;
  s.gold = Math.max(0, Math.floor(Number(raw.gold) || 0));
  s.cleared = Math.max(0, Math.min(STAGES, Math.floor(Number(raw.cleared) || 0)));
  s.bestWave = Math.max(0, Math.floor(Number(raw.bestWave) || 0));
  if (Array.isArray(raw.stars))
    s.stars = raw.stars.slice(0, STAGES).map((v) => Math.max(0, Math.min(3, Number(v) || 0)));
  if (Array.isArray(raw.levels))
    s.levels = LINES.map((l, i) =>
      Math.max(0, Math.min(l.max, Math.floor(Number(raw.levels![i]) || 0))),
    );
  return s;
}

export const lineLevel = (save: BhootSave, id: LineId) => save.levels[LINE_INDEX[id]] ?? 0;
/** 某条线从 u 级升到 u+1 级的价格；满级返回 Infinity。 */
export function costAt(id: LineId, u: number) {
  const l = LINES[LINE_INDEX[id]]!;
  return u >= l.max ? Infinity : Math.round(COST_BASE * l.grow ** u);
}
/** 这条线升下一级的价格；满级返回 Infinity。 */
export const lineCost = (save: BhootSave, id: LineId) => costAt(id, lineLevel(save, id));
export const canBuy = (save: BhootSave, id: LineId) => save.gold >= lineCost(save, id);
/** 买一级，成功返回 true（会改 save）。 */
export function buyLine(save: BhootSave, id: LineId) {
  const cost = lineCost(save, id);
  if (save.gold < cost) return false;
  save.gold -= cost;
  save.levels[LINE_INDEX[id]] = lineLevel(save, id) + 1;
  return true;
}
/** 四条线一共升了多少级 / 占总数的比例。 */
export const totalLevels = (save: BhootSave) => save.levels.reduce((s, v) => s + v, 0);
export const workshopShare = (save: BhootSave) => totalLevels(save) / TOTAL_LEVELS;

/** 各条线在某一级的效果数值（给界面显示“现在 → 下一级”）。 */
export function lineValue(id: LineId, u: number) {
  const v = Math.max(0, Math.min(LINES[LINE_INDEX[id]]!.max, u));
  switch (id) {
    case 'tope':
    case 'deewar':
      return 1.06 ** v;
    case 'tez':
      return 1 + 0.02 * v;
    case 'taleem':
      return 1 + 0.015 * v;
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
 * 结算一局战役（会改 save）：过关首通给 stageGold(n)，重打给 25%；这一关每多拿一颗以前没拿过的星再加 15%；
 * 失败按进度给 15%。返回这次拿到的金币。progress = world.progress()。
 */
export function settle(
  save: BhootSave,
  stage: number,
  won: boolean,
  stars: number,
  progress: number,
) {
  const g = stageGold(stage);
  let gold: number;
  if (won) {
    const first = stage > save.cleared;
    const had = save.stars[stage - 1] ?? 0;
    const st = Math.max(0, Math.min(3, Math.floor(stars)));
    gold = Math.round(g * ((first ? 1 : REPLAY_SHARE) + STAR_SHARE * Math.max(0, st - had)));
    save.cleared = Math.max(save.cleared, stage);
    for (let i = 0; i < stage - 1; i++) save.stars[i] ??= 0;
    save.stars[stage - 1] = Math.max(had, st);
  } else gold = Math.round(g * FAIL_SHARE * Math.max(0, Math.min(1, progress)));
  save.gold += gold;
  return gold;
}

/**
 * 结算一局无尽（会改 save）：segments = 撑过了几段（world.segment），wave = 一共打到第几波（world.wave）。
 * 每撑过一段给 stageGold(已通过的最高关) × 20%，最多算 10 段。好友对战（party）不要调这个。
 */
export function settleEndless(save: BhootSave, segments: number, wave: number) {
  save.bestWave = Math.max(save.bestWave, Math.floor(wave) || 0);
  const gold = Math.round(
    stageGold(Math.max(1, save.cleared)) * ENDLESS_SHARE * Math.max(0, Math.min(10, segments)),
  );
  save.gold += gold;
  return gold;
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

/** “标准玩家”每关拿几颗星（用来定标准工坊等级）。 */
export const PAR_STARS = 2;
/** “按正常收益升级”的标准存档：1..n-1 关各首通一次（两星）、金币全花在最便宜的线上。 */
const PAR: number[][] = [];
function buildPar() {
  const s = newBhootSave();
  PAR[1] = [...s.levels];
  for (let n = 1; n <= STAGES; n++) {
    settle(s, n, true, PAR_STARS, 1);
    autoBuy(s);
    PAR[n + 1] = [...s.levels];
  }
}
/** 打第 n 关时标准玩家的工坊等级（n = STAGES + 1 是打通之后）。 */
export function parLevels(n: number): number[] {
  if (!PAR.length) buildPar();
  return PAR[Math.max(1, Math.min(STAGES + 1, Math.floor(n)))]!;
}
/** 标准玩家打第 n 关时的加成。 */
export function parLoadout(n: number): Loadout {
  const s = newBhootSave();
  s.levels = [...parLevels(n)];
  return loadoutOf(s);
}
