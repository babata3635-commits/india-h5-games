import Phaser from 'phaser';
import type { RoundView, WagerInfo } from '@khelo/sun-sdk';
import { FONT, INK } from './fx';
import { num, t } from './i18n';
import { SunSDK, sdkReady } from './sdk';
import { loadJSON, saveJSON } from './storage';
import { isMax } from './max';
import { dim, label, makeButton, makePanel, popIn } from './ui';

/**
 * 竞猜类游戏共用：对局请求、错误提示、18+ 和「Sun 不能提现」的提示、规则弹窗。
 * 结果全部由服务端产生（sun-api 的 /v1/rounds/*），这里只负责把请求发给大厅。
 */

export type WagerFail =
  'insufficient' | 'paidOnly' | 'region' | 'limit' | 'closed' | 'conflict' | 'offline' | 'error';
export type RoundResult<S> = { ok: true; round: RoundView<S> } | { ok: false; fail: WagerFail };

let counter = 0;
const uid = (p: string) =>
  `${p}-${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function failOf(reason: string, message?: string): WagerFail {
  if (reason === 'insufficient') return 'insufficient';
  if (message === 'DAILY_LIMIT') return 'limit';
  if (message === 'WAGER_DISABLED') return 'closed';
  if (message === 'WAGER_FUNDS') return 'paidOnly';
  if (message === 'WAGER_REGION') return 'region';
  if (message === 'ROUND_CONFLICT') return 'conflict';
  if (message === 'not_initialized' || message === 'unsupported') return 'offline';
  return 'error';
}

export class Wager<S> {
  constructor(readonly gameId: string) {}

  /** 当前是不是 Max 版（押注翻倍）。 */
  get max() {
    return isMax(this.gameId);
  }

  private get variant(): { variant?: 'max' } {
    return this.max ? { variant: 'max' } : {};
  }

  get available() {
    return sdkReady();
  }

  async info(): Promise<WagerInfo | null> {
    if (!sdkReady()) return null;
    const r = await SunSDK.requestRound({ op: 'config', ...this.variant });
    return r.ok && r.result.op === 'config' ? r.result.info : null;
  }

  async current(): Promise<RoundView<S> | null> {
    if (!sdkReady()) return null;
    const r = await SunSDK.requestRound({ op: 'current', ...this.variant });
    return r.ok && r.result.op === 'current' ? (r.result.round as RoundView<S> | null) : null;
  }

  /** 开局。defer = true：一步就结算的玩法先不在大厅更新余额，动画播完调 reveal()。 */
  async start(params: unknown, defer = false): Promise<RoundResult<S>> {
    if (!sdkReady()) return { ok: false, fail: 'offline' };
    const r = await SunSDK.requestRound({
      op: 'start',
      ...this.variant,
      clientRoundId: uid(this.gameId),
      params,
      ...(defer ? { defer } : {}),
    });
    if (!r.ok) return { ok: false, fail: failOf(r.reason, r.message) };
    if (r.result.op !== 'start') return { ok: false, fail: 'error' };
    return { ok: true, round: r.result.round as RoundView<S> };
  }

  /** 走一步。defer = true：结算后先不在大厅更新余额，动画播完调 reveal()。 */
  async act(round: RoundView<S>, action: unknown, defer = true): Promise<RoundResult<S>> {
    if (!sdkReady()) return { ok: false, fail: 'offline' };
    const actionId = uid('a');
    const req = {
      op: 'act' as const,
      ...this.variant,
      roundId: round.roundId,
      actionId,
      seq: round.seq,
      action,
      defer,
    };
    let r = await SunSDK.requestRound(req);
    // 网络抖动：用同一个 actionId 重试一次（服务端幂等，不会走两步）
    if (!r.ok && r.message === 'timeout') r = await SunSDK.requestRound(req);
    if (!r.ok) return { ok: false, fail: failOf(r.reason, r.message) };
    if (r.result.op !== 'act') return { ok: false, fail: 'error' };
    return { ok: true, round: r.result.round as RoundView<S> };
  }

  reveal() {
    SunSDK.reveal();
  }
}

export function failText(f: WagerFail) {
  return t(`wager.${f}`);
}

// ---------------------------------------------------------------- 弹窗

export interface ModalOpts {
  title: string;
  lines: string[];
  ok: string;
  onOk?: () => void;
  width?: number;
  /** 文字前面的小图标（ui 图集帧） */
  icon?: string;
}

/** 通用说明弹窗（规则、提示）。返回关闭函数。 */
export function showModal(scene: Phaser.Scene, o: ModalOpts) {
  const { width: W, height: H } = scene.scale;
  const shade = dim(scene, 0.66).setDepth(2000);
  const pw = o.width ?? Math.min(640, W - 60);
  const texts = o.lines.map((ln) =>
    scene.add
      .text(0, 0, ln, {
        fontFamily: FONT,
        fontSize: '28px',
        color: INK,
        wordWrap: { width: pw - 110 },
        lineSpacing: 4,
      })
      .setOrigin(0, 0),
  );
  const bodyH = texts.reduce((a, tx) => a + tx.height + 18, 0);
  const ph = Math.min(H - 80, 150 + bodyH + 140);
  const panel = scene.add.container(W / 2, H / 2).setDepth(2001);
  panel.add(makePanel(scene, pw, ph));
  if (o.icon) panel.add(scene.add.image(0, -ph / 2 + 10, 'ui', o.icon).setScale(0.8));
  panel.add(label(scene, 0, -ph / 2 + 80, o.title, { size: 46, color: INK, maxWidth: pw - 80 }));
  let y = -ph / 2 + 130;
  for (const tx of texts) {
    const dot = scene.add.circle(-pw / 2 + 52, y + 18, 7, 0xff9f1c).setStrokeStyle(3, 0x1d2b53);
    tx.setPosition(-pw / 2 + 72, y);
    panel.add([dot, tx]);
    y += tx.height + 18;
  }
  const close = () => {
    shade.destroy();
    panel.destroy();
  };
  panel.add(
    makeButton(
      scene,
      0,
      ph / 2 - 76,
      o.ok,
      () => {
        close();
        o.onOk?.();
      },
      { width: Math.min(460, pw - 80), height: 96 },
    ),
  );
  popIn(scene, panel);
  return close;
}

const GATE_KEY = 'khelo:wager-ok';
/**
 * 大厅的首次玩法说明里已经点过「我已满 18 岁」（apps/lobby/components/HowToPlay.tsx 写这个键，值 = 确认的年龄）。
 * 那边只写了固定的三句（18+、不能提现、注意休息），所以只有这里也只有这三句时才算数。
 */
const LOBBY_GATE_KEY = 'khelo:wager-ok-lobby';

/**
 * 第一次进入竞猜游戏：18+ 确认 + 「Sun 只能在游戏里用，不能提现/兑换/转让」+ 每日上限。
 * 已经确认过就直接回调。大厅的玩法说明盖在游戏上面时，玩家在那边确认了，这里的弹窗跟着关掉，不用点两次。
 */
export function ageGate(scene: Phaser.Scene, info: WagerInfo | null, onOk: () => void) {
  const age = info?.minAge ?? 18;
  if (age <= 0 || loadJSON<number>(GATE_KEY, 0) >= age) return onOk();
  const extra = [
    ...(info?.freeSunOnly ? [t('wager.gatePaid')] : []),
    ...(info && info.dailyLossCap > 0
      ? [t('wager.gateLimit', { cap: num(info.dailyLossCap) })]
      : []),
  ];
  const lobbyOk = () => extra.length === 0 && loadJSON<number>(LOBBY_GATE_KEY, 0) >= age;
  const accept = () => {
    saveJSON(GATE_KEY, age);
    onOk();
  };
  if (lobbyOk()) return accept();
  const lines = [t('wager.gate18', { age }), t('wager.gateNoCash'), ...extra, t('wager.gateBreak')];
  let done = false;
  const stop = () => {
    done = true;
    window.removeEventListener('storage', onStorage);
  };
  // 同源的大厅页面写 localStorage 时，iframe 里会收到 storage 事件
  const onStorage = () => {
    if (done || !lobbyOk()) return;
    stop();
    close();
    accept();
  };
  const close = showModal(scene, {
    title: t('wager.gateTitle'),
    lines,
    ok: t('wager.gateOk', { age }),
    icon: 'sun',
    onOk: () => {
      stop();
      accept();
    },
  });
  window.addEventListener('storage', onStorage);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
}

/** 屏幕最下面一行小字：18+ · 不能提现。 */
export function footerNote(scene: Phaser.Scene, y?: number) {
  const { width: W, height: H } = scene.scale;
  return scene.add
    .text(W / 2, y ?? H - 6, t('wager.footer'), {
      fontFamily: FONT,
      fontSize: '18px',
      color: '#FFFFFF',
      stroke: INK,
      strokeThickness: 4,
    })
    .setOrigin(0.5, 1)
    .setAlpha(0.85)
    .setDepth(600);
}

/** 押注额选择条。返回容器和当前选择。 */
export function stakePicker(
  scene: Phaser.Scene,
  x: number,
  y: number,
  stakes: number[],
  initial: number,
  onChange: (v: number) => void,
  width = 660,
) {
  const c = scene.add.container(x, y);
  const n = stakes.length;
  const gap = 10;
  const w = Math.min(150, (width - gap * (n - 1)) / n);
  let value = stakes.includes(initial) ? initial : stakes[0]!;
  const chips: Array<{ v: number; g: Phaser.GameObjects.Graphics; tx: Phaser.GameObjects.Text }> =
    [];
  const draw = () => {
    for (const ch of chips) {
      const on = ch.v === value;
      ch.g.clear();
      ch.g.fillStyle(0x1d2b53, 1).fillRoundedRect(-w / 2, -30, w, 66, 33);
      ch.g.fillStyle(on ? 0xffc93c : 0xfff4dc, 1).fillRoundedRect(-w / 2, -34, w, 62, 31);
      ch.g.lineStyle(4, 0x1d2b53, 1).strokeRoundedRect(-w / 2, -34, w, 62, 31);
      ch.tx.setColor(on ? INK : '#5A6487');
    }
  };
  stakes.forEach((v, i) => {
    const cx = (i - (n - 1) / 2) * (w + gap);
    const g = scene.add.graphics();
    const sun = scene.add.image(-w / 2 + 28, -3, 'ui', 'sun_mark').setScale(0.3);
    const tx = scene.add
      .text(12, -4, num(v), { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: INK })
      .setOrigin(0.5);
    if (tx.width > w - 58) tx.setScale((w - 58) / tx.width);
    const chip = scene.add.container(cx, 0, [g, sun, tx]).setSize(w, 66);
    chip.setInteractive({ useHandCursor: true });
    chip.on('pointerup', () => {
      value = v;
      draw();
      scene.tweens.add({
        targets: chip,
        scale: { from: 0.9, to: 1 },
        duration: 180,
        ease: 'Back.Out',
      });
      onChange(v);
    });
    chips.push({ v, g, tx });
    c.add(chip);
  });
  draw();
  return {
    container: c,
    get value() {
      return value;
    },
  };
}
