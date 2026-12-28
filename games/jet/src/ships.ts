/**
 * 三架可选飞机的存档和外观（玩法数值在 logic/world.ts 的 SHIPS）。
 * 选了哪架、哪架看广告解锁过，都存在本地存档里（按账号分开，见 _kit/src/storage.ts）。
 * 好友对战一律用卡车彩绘机，比分才公平。
 */
import { loadProgress } from '../../_kit/src/stageui';
import { loadJSON, saveJSON } from '../../_kit/src/storage';
import { MAX_STAGE } from './logic/stage';
import { SHIPS, SHIP_IDS, type ShipId } from './logic/world';

const PICK_KEY = 'jet:ship';
const AD_KEY = 'jet:shipAds';

const isShip = (x: unknown): x is ShipId => SHIP_IDS.includes(x as ShipId);

export function isUnlocked(id: ShipId): boolean {
  const u = SHIPS[id].unlock;
  if (u === 0) return true;
  if (u === 'ad') return loadJSON<string[]>(AD_KEY, []).includes(id);
  return loadProgress('jet', MAX_STAGE).cleared >= u;
}
export function markAdUnlocked(id: ShipId) {
  const got = loadJSON<string[]>(AD_KEY, []);
  if (!got.includes(id)) saveJSON(AD_KEY, [...got, id]);
}
/** 现在用哪架（没解锁的不算）。 */
export function selectedShip(): ShipId {
  const s = loadJSON<string>(PICK_KEY, 'truck');
  return isShip(s) && isUnlocked(s) ? s : 'truck';
}
export function selectShip(id: ShipId) {
  saveJSON(PICK_KEY, id);
}

/** 外观：机身图、受击闪白图、尾焰、第一章火花子弹，其余武器按 tint 整体染色，trail 是飞行时往后飘的小粒子。 */
export interface ShipLook {
  body: string;
  flash: string;
  flame: (i: number) => string;
  spark: string;
  spark2: string;
  tint: number | null;
  trail: string | null;
}
export function shipLook(id: ShipId): ShipLook {
  if (id === 'truck')
    return {
      body: 'jet',
      flash: 'jet_flash',
      flame: (i) => `flame_${i}`,
      spark: 'b_spark',
      spark2: 'b_spark2',
      tint: null,
      trail: null,
    };
  return {
    body: `ship_${id}`,
    flash: `ship_${id}_flash`,
    flame: (i) => `flame_${id}_${i}`,
    spark: `b_spark_${id}`,
    spark2: `b_spark2_${id}`,
    tint: id === 'titli' ? 0xd8ccff : 0xffe2a0,
    trail: `fx_${id}`,
  };
}
