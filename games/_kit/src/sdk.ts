import { SunSDK, type InitInfo, type SunItem } from '@khelo/sun-sdk';
import { setLang, t } from './i18n';
import { loadJSON, saveJSON } from './storage';

/**
 * 游戏对 SDK 的薄封装：init 只调一次；SDK 不可用时游戏仍然能玩（只是不能花 Sun）。
 * 游戏只报 item / level，价格和确认弹窗都由大厅/服务端负责。
 */
let info: InitInfo | null = null;
let ready: Promise<InitInfo | null> | null = null;

SunSDK.onLang(setLang);

export function initSdk(gameId: string): Promise<InitInfo | null> {
  ready ??= SunSDK.init({
    gameId,
    // 生产包不进 mock：不在大厅里打开时没有钱包，游戏照常能玩，只是不显示花 Sun 的按钮
    allowMock: import.meta.env.DEV || import.meta.env.VITE_SUN_MOCK === '1',
  }).then(
    (i) => (info = i),
    (e) => {
      console.warn('[game] SunSDK init failed, Sun spending disabled', e);
      return null;
    },
  );
  return ready;
}

export function sdkReady() {
  return info !== null;
}

/** 用来在按钮上显示的参考价格（真实扣费以服务端为准）。 */
export function priceOf(item: SunItem, level?: number): number | undefined {
  return info ? SunSDK.getPrice(item, level) : undefined;
}

export type SpendOutcome = 'ok' | 'cancelled' | 'insufficient' | 'error';

export async function spend(item: SunItem, level?: number): Promise<SpendOutcome> {
  if (!info) return 'error';
  if (isAdItem(item)) {
    // 这一局送的还没用完：直接生效，不问大厅
    if (freeLeft(item) > 0) {
      run.free[item] = (run.free[item] ?? 0) + 1;
      changed();
      return 'ok';
    }
    if (adsLeft() <= 0) return 'error';
    const r = await SunSDK.requestSpend(item, { level });
    if (!r.ok) return r.reason;
    run.ads++;
    changed();
    return 'ok';
  }
  const r = await SunSDK.requestSpend(item, { level });
  return r.ok ? 'ok' : r.reason;
}

// ───────────────────────── 看广告换道具（docs/contracts/item-ads.md） ─────────────────────────
//
// 大厅给这个游戏开了这个玩法时（init 里带 ads）：除跳关外的道具不再花 Sun。
// 每局先送几个（游戏用 setFreeKit 定），用完后 spend() 会让大厅放一条视频，看完才算成功；
// 每局最多看 perRun 次。没开时下面这些函数都按「花 Sun」回答，游戏不用分两套写。

export type FreeKit = Partial<Record<SunItem, number>>;

interface RunState {
  /** 这一局已经用掉的免费道具 */
  free: FreeKit;
  /** 这一局看了几次广告 */
  ads: number;
}

let freeKit: FreeKit = {};
let run: RunState = { free: {}, ads: 0 };
let runKey = '';
const listeners = new Set<() => void>();

function changed() {
  if (runKey) saveJSON(runKey, run);
  listeners.forEach((cb) => cb());
}

/** 这个游戏现在是不是「看广告换道具」。init 之前、没接大厅、大厅没开时都是 false。 */
export function adsOn(): boolean {
  return info !== null && SunSDK.getItemAds() !== undefined;
}

/** 这个道具是不是走广告（不花 Sun）。跳关永远不是。 */
export function isAdItem(item: SunItem): boolean {
  return info !== null && (SunSDK.getItemAds()?.items.includes(item) ?? false);
}

/**
 * 每局送几个：initSdk() 之后调一次。只在「看广告换道具」开着时生效。
 * gameId 用来分开存这一局的用量：读档续玩（不调 payEntry）时接着算，刷新页面不会重新送一遍。
 */
export function setFreeKit(gameId: string, kit: FreeKit) {
  freeKit = { ...kit };
  runKey = `adrun:${gameId}`;
  const saved = loadJSON<Partial<RunState> | null>(runKey, null);
  run = {
    free: saved?.free && typeof saved.free === 'object' ? { ...saved.free } : {},
    ads: Number.isInteger(saved?.ads) && saved!.ads! >= 0 ? saved!.ads! : 0,
  };
  listeners.forEach((cb) => cb());
}

/** 开新的一局：送的道具给满、广告次数清零。payEntry() 会调；不走 payEntry 的开局自己调。 */
export function newRun() {
  run = { free: {}, ads: 0 };
  changed();
}

/** 这一局这个道具还剩几个免费的（没开、或不是走广告的道具时是 0）。 */
export function freeLeft(item: SunItem): number {
  if (!isAdItem(item)) return 0;
  return Math.max(0, (freeKit[item] ?? 0) - (run.free[item] ?? 0));
}

/** 这一局还能看几次广告。 */
export function adsLeft(): number {
  const a = info ? SunSDK.getItemAds() : undefined;
  return a ? Math.max(0, a.perRun - run.ads) : 0;
}

/** 这个道具现在还拿不拿得到：花 Sun 的一直可以；走广告的要么还有免费的，要么这一局还能看广告。 */
export function canGet(item: SunItem): boolean {
  if (!info) return false;
  return !isAdItem(item) || freeLeft(item) > 0 || adsLeft() > 0;
}

/** spend() 返回 error 时给玩家看的那句话（花 Sun 的和看广告的不一样）。 */
export function spendError(item: SunItem): string {
  if (!isAdItem(item)) return t('spend.error');
  return canGet(item) ? t('spend.adError') : t('spend.adLimit');
}

/** 免费数量、广告次数变了（按钮上的「免费 / 广告」跟着换）。返回取消函数。 */
export function onItemsChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export { SunSDK };
export type { SunItem };

/** 最小的场景形状，避免这个文件依赖 Phaser。 */
interface FeeScene {
  scene: {
    pause(): unknown;
    resume(): unknown;
    start(key: string): unknown;
    isActive(key?: string): boolean;
  };
  sys: { isPaused(): boolean; events: { once(ev: string, fn: () => void): unknown } };
}

let feeSeq = 0;

/**
 * 开局费（economy v2）：在 GameScene.create() 开头调一次，好友对战和读档续玩不要调。
 * 大厅开了收费时，场景先停住等服务端扣费（先扣阳光桶再扣钱包，一般 200ms 内）：
 * - 成功 → 继续；
 * - Sun 不够 → 大厅弹提示，游戏回到 home 场景；
 * - 网络出错 → 放行（宁可少收一局，也不把玩家卡在外面）。
 * 没接大厅、没开收费时什么都不做。结束不用管：gameOver() 时大厅会自动结算这一局。
 */
export function payEntry(scene: FeeScene, opts: { level?: number; home?: string } = {}) {
  newRun();
  if (!info || !SunSDK.getPlayFee()) return;
  const seq = ++feeSeq;
  let settled = false;
  let paused = false;
  // create() 里直接 pause 会被场景管理器随后的 RUNNING 状态盖掉，所以等到第一帧再停
  scene.sys.events.once('preupdate', () => {
    if (settled || seq !== feeSeq) return;
    paused = true;
    scene.scene.pause();
  });
  void SunSDK.startPlay({ level: opts.level }).then((r) => {
    settled = true;
    if (seq !== feeSeq) return; // 场景已经重开过，这次结果作废
    if (!r.ok && r.reason === 'insufficient') {
      scene.scene.start(opts.home ?? 'Menu');
      return;
    }
    // 中途被暂停浮层接管时不抢着恢复，交给浮层
    if (paused && scene.sys.isPaused() && !scene.scene.isActive('Pause')) scene.scene.resume();
  });
}
