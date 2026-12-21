/**
 * 奖励飞行：把逻辑层的资源事件（金币 / 星星 / 体力 / 经验 / 工具）变成"飞向计数器"的动画，
 * 到达时计数器滚动 + 弹一下 + 音效。场景页和棋盘共用。
 */
import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { floatText } from '../../../_kit/src/fx';
import { flyTo, punch } from '../../../_kit/src/fx2';
import { num } from '../../../_kit/src/i18n';
import type { Gift, ToolId } from '../logic/economy';
import type { GameEvent } from '../logic/game';
import { ATLAS } from './art';
import type { Hud, Res } from './hud';

type XY = { x: number; y: number };

const FRAME: Record<Res, string> = {
  coins: 'ic_coin',
  stars: 'ic_star',
  energy: 'ic_bolt',
  xp: 'ic_xp',
};
const SOUND: Record<Res, string> = { coins: 'coin', stars: 'star', energy: 'energy', xp: 'tap' };

export const toolFrame = (tool: ToolId) => `tool_${tool}`;

/** 一种资源从 from 飞到 HUD */
export function flyRes(
  scene: Phaser.Scene,
  hud: Hud,
  res: Res,
  delta: number,
  from: XY,
  delay = 0,
  label = true,
) {
  if (delta <= 0) {
    hud.sync(true, res);
    return;
  }
  const count = Math.max(1, Math.min(res === 'xp' ? 4 : 8, Math.ceil(Math.sqrt(delta) * 1.4)));
  const go = () => {
    if (label)
      floatText(scene, from.x, from.y - 20, `+${num(delta)}`, {
        size: 30,
        color:
          res === 'stars'
            ? '#FFE27A'
            : res === 'energy'
              ? '#BDEBFF'
              : res === 'xp'
                ? '#C9E8FF'
                : '#FFF4DC',
        depth: 905,
      });
    flyTo(scene, from, hud.target(res), {
      texture: ATLAS,
      frame: FRAME[res],
      count,
      size: res === 'xp' ? 34 : 42,
      ms: 560,
      depth: 960,
      onEach: (i) => {
        punch(hud.icon(res) as never, 0.25);
        if (i % 2 === 0) Sfx.play(SOUND[res], { volume: 0.45, rate: 1 + i * 0.04 });
      },
      onDone: () => hud.sync(true, res),
    });
  };
  if (delay) scene.time.delayedCall(delay, go);
  else go();
}

/**
 * 把一串事件里的资源变化飞到 HUD（同一种合并成一次）。
 * toolTo：工具飞去哪（棋盘的底栏），没有就飞到屏幕中间消失。
 */
export function flyEvents(
  scene: Phaser.Scene,
  hud: Hud,
  events: GameEvent[],
  from: XY,
  o: { toolTo?: (tool: ToolId) => XY | null; onTool?: (tool: ToolId) => void; delay?: number } = {},
) {
  const sum: Record<Res, number> = { coins: 0, stars: 0, energy: 0, xp: 0 };
  const tools: ToolId[] = [];
  for (const e of events) {
    if (e.t === 'coins' && e.delta > 0) sum.coins += e.delta;
    else if (e.t === 'stars' && e.delta > 0) sum.stars += e.delta;
    else if (e.t === 'energy' && e.delta > 0) sum.energy += e.delta;
    else if (e.t === 'xp') sum.xp += e.delta;
    else if (e.t === 'tool' && e.delta > 0) for (let i = 0; i < e.delta; i++) tools.push(e.tool);
  }
  let d = o.delay ?? 0;
  for (const r of ['stars', 'coins', 'energy', 'xp'] as Res[]) {
    if (sum[r] > 0) {
      flyRes(
        scene,
        hud,
        r,
        sum[r],
        { x: from.x + (r === 'coins' ? 30 : r === 'energy' ? -30 : 0), y: from.y },
        d,
      );
      d += 140;
    } else hud.sync(true, r);
  }
  tools.forEach((tool, i) => {
    const to = o.toolTo?.(tool) ?? null;
    const img = scene.add.image(from.x, from.y, ATLAS, toolFrame(tool)).setDepth(960).setScale(0);
    scene.tweens.add({
      targets: img,
      scale: 0.8,
      duration: 260,
      delay: d + i * 120,
      ease: 'Back.Out',
    });
    scene.tweens.add({
      targets: img,
      x: to?.x ?? from.x,
      y: to?.y ?? from.y - 80,
      scale: to ? 0.5 : 0,
      alpha: to ? 1 : 0,
      delay: d + i * 120 + 380,
      duration: 480,
      ease: 'Cubic.In',
      onComplete: () => {
        img.destroy();
        o.onTool?.(tool);
        Sfx.play('pick', { volume: 0.5 });
      },
    });
  });
}

/** 礼包内容 → 图标列表（每日礼物、升级、章末） */
export function giftItems(g: Gift | Record<string, number | boolean | undefined>) {
  const out: Array<{ frame: string; n: number }> = [];
  const v = g as Record<string, number | boolean | undefined>;
  if (v.refill) out.push({ frame: 'tool_energy', n: 0 });
  if (typeof v.energy === 'number' && v.energy) out.push({ frame: 'ic_bolt', n: v.energy });
  if (typeof v.coins === 'number' && v.coins) out.push({ frame: 'ic_coin', n: v.coins });
  if (typeof v.wand === 'number' && v.wand) out.push({ frame: 'tool_wand', n: v.wand });
  if (typeof v.scissors === 'number' && v.scissors)
    out.push({ frame: 'tool_scissors', n: v.scissors });
  if (typeof v.clock === 'number' && v.clock) out.push({ frame: 'tool_clock', n: v.clock });
  if (typeof v.bolt === 'number' && v.bolt) out.push({ frame: `bolt_${v.bolt}`, n: 1 });
  return out;
}
