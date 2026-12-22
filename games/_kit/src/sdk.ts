import { SunSDK, type InitInfo, type SunItem } from '@khelo/sun-sdk';
import { setLang } from './i18n';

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
  const r = await SunSDK.requestSpend(item, { level });
  return r.ok ? 'ok' : r.reason;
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
