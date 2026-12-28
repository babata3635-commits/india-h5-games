/**
 * 画面层共享的状态：当前这局 ShaadiGame（存档读写）、Sun 道具（每次打开的上限）、进度上报。
 * 所有场景都从 store() 取同一个对象；改动后调 markDirty()，每秒最多写一次存档。
 */
import Phaser from 'phaser';
import { Sfx } from '../../_kit/src/audio';
import { t } from '../../_kit/src/i18n';
import { SunSDK, sdkReady, spend, spendError } from '../../_kit/src/sdk';
import { loadJSON, saveJSON } from '../../_kit/src/storage';
import { toast } from '../../_kit/src/ui';
import { SAVE_KEY, ShaadiGame, type GameEvent, type GameResult, type SunItem } from './logic/game';

/** 每次打开游戏最多用几次（设计文档：每局上限） */
export const SUN_CAP: Record<SunItem, number> = {
  extra_moves: 5,
  hint: 5,
  reroll: 10,
  skip_level: 3,
};

interface Store {
  game: ShaadiGame;
  fresh: boolean;
  dirty: boolean;
  sunUsed: Record<string, number>;
}

let st: Store | null = null;
let saveTimer = 0;

/** 本地日期 YYYY-MM-DD（每日礼物 / 任务用玩家本地日期） */
export function today(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function store(): Store {
  if (st) return st;
  const raw = loadJSON<unknown>(SAVE_KEY, null);
  const seed = (Math.random() * 0xffffffff) >>> 0;
  const { game, fresh } = ShaadiGame.load(raw, Date.now(), seed);
  game.syncDay(today());
  st = { game, fresh, dirty: fresh, sunUsed: {} };
  flush();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flush();
    });
    window.addEventListener('pagehide', flush);
  }
  return st;
}

export const game = () => store().game;

export function markDirty() {
  const s = store();
  s.dirty = true;
  if (saveTimer) return;
  saveTimer = window.setTimeout(() => {
    saveTimer = 0;
    flush();
  }, 800);
}

export function flush() {
  if (!st || !st.dirty) return;
  st.dirty = false;
  saveJSON(SAVE_KEY, st.game.toSave());
}

/** 开发调试：换一个存档（自动玩脚本 / 截图用） */
export function replaceGame(g: ShaadiGame) {
  store().game = g;
  st!.dirty = true;
  flush();
}

export function reportProgress(over = false) {
  const p = game().progress();
  const cleared = Math.max(0, p.level - 1);
  SunSDK.reportProgress({ ...p, cleared });
  if (over) SunSDK.gameOver({ ...p, cleared });
}

/** 这次打开还能用几次 */
export function sunLeft(item: SunItem): number {
  return Math.max(0, (SUN_CAP[item] ?? 0) - (store().sunUsed[item] ?? 0));
}

/** 能不能显示花 Sun 的按钮 */
export function sunShown(item: SunItem): boolean {
  return sdkReady() && sunLeft(item) > 0;
}

let spending = false;

/**
 * 花 Sun 用道具：先确认有意义（canApplySun），扣费成功后 applySun。
 * 返回 applySun 的结果（失败 / 取消 = null）。
 */
export async function buySun(
  scene: Phaser.Scene,
  item: SunItem,
  arg: { slot?: number; style?: number } = {},
): Promise<GameEvent[] | null> {
  const g = game();
  if (spending) return null;
  if (!sdkReady()) {
    toast(scene, t('shaadi.sunOffline'));
    return null;
  }
  if (sunLeft(item) <= 0) {
    toast(scene, t('shaadi.sunCap'));
    return null;
  }
  if (!g.canApplySun(item, arg)) {
    toast(scene, t('shaadi.sunUseless'));
    return null;
  }
  spending = true;
  try {
    const r = await spend(item);
    if (r !== 'ok') {
      if (r === 'error') toast(scene, spendError());
      return null;
    }
    const s = store();
    s.sunUsed[item] = (s.sunUsed[item] ?? 0) + 1;
    Sfx.play('sun_spend');
    const res: GameResult = g.applySun(item, arg);
    markDirty();
    return res.ok ? res.events : null;
  } finally {
    spending = false;
  }
}

/** mm:ss / h:mm:ss */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// ───────── 开发调试（截图 / 自动玩脚本用，生产包里没有） ─────────
if (import.meta.env.DEV && typeof window !== 'undefined') {
  void import('./logic/bot').then(({ botStep }) => {
    (window as unknown as { __shaadiDev?: object }).__shaadiDev = {
      game,
      flush: () => {
        store().dirty = true;
        flush();
      },
      /** 机器人走 n 步；decorate=false 时星星攒着不花 */
      bot(n: number, decorate = true) {
        const g = game();
        let now = Date.now();
        for (let i = 0; i < n; i++) {
          const hold = g.stars;
          if (!decorate) g.stars = 0;
          const r = botStep(g, now);
          if (!decorate) g.stars += hold;
          if (r.kind === 'wait') now = r.until + 1;
          else if (r.kind === 'idle') g.energy = Math.max(g.energy, 100);
          now += 2000;
        }
        g.tick(Date.now());
        store().dirty = true;
        flush();
      },
    };
  });
}
