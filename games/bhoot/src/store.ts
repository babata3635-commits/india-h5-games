import { loadJSON, saveJSON } from '../../_kit/src/storage';
import { fixSave, type BhootSave } from './logic/karkhana';
import { MERGE_IDS, type MergeId } from './logic/skills';

/** 本地存档（键的账号前缀由 kit 的 storage 加）：进度 + 工坊、无尽最高分、合成图鉴。 */
export const GAME_ID = 'bhoot';
const SAVE = 'bhoot:save';
const META = 'bhoot:meta';

interface Meta {
  best: number;
  /** 合成过的进化 / 终极 → 次数 */
  codex: Partial<Record<MergeId, number>>;
}

export const loadSave = (): BhootSave => fixSave(loadJSON<Partial<BhootSave> | null>(SAVE, null));
export const storeSave = (s: BhootSave) => saveJSON(SAVE, s);

export function loadMeta(): Meta {
  const m = loadJSON<Partial<Meta> | null>(META, null) ?? {};
  const codex: Meta['codex'] = {};
  for (const id of MERGE_IDS) {
    const n = Math.floor(Number(m.codex?.[id]) || 0);
    if (n > 0) codex[id] = n;
  }
  return { best: Math.max(0, Math.floor(Number(m.best) || 0)), codex };
}

/** 记一次合成，返回是不是第一次做出来（图鉴点亮）。 */
export function recordMerge(id: MergeId): boolean {
  const m = loadMeta();
  const first = !m.codex[id];
  m.codex[id] = (m.codex[id] ?? 0) + 1;
  saveJSON(META, m);
  return first;
}

/** 记无尽最高分，返回是不是新纪录。 */
export function recordBest(score: number): boolean {
  const m = loadMeta();
  if (score <= m.best) return false;
  m.best = score;
  saveJSON(META, m);
  return true;
}
