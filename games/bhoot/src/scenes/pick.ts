import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, INK } from '../../../_kit/src/fx';
import { flash, glowPulse, ring, shake } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { sdkReady, spend, spendError } from '../../../_kit/src/sdk';
import { dim, label, makeButton, spendButton, toast } from '../../../_kit/src/ui';
import {
  EVOS,
  isMaha,
  MAHAS,
  MAX_LV,
  nextMerges,
  SKILL_IDS,
  SKILLS,
  type Card,
  type MergeId,
  type SkillId,
} from '../logic/skills';
import type { World } from '../logic/world';
import { AU, type Img } from './common';

const RARE_COLOR = {
  common: 0x3fc7a8,
  rare: 0x5aa8ff,
  epic: 0xc07bff,
  evo: 0xffc93c,
  maha: 0xff7be0,
} as const;
/** Sun 换卡每局最多几次。 */
export const MAX_SUN_REROLL = 3;
/** 好友对战不能慢慢想：到点自动选第一张。 */
const RACE_PICK_SEC = 6;

export interface PickHooks {
  race: boolean;
  /** 已经用 Sun 换过几次卡 */
  sunRerolls: () => number;
  onSunReroll: () => void;
  onPick: (card: Card) => void;
}

/** 三选一界面。world.state === 'pick' 时打开；选完（或再出一批）由场景重新打开。 */
export class PickPanel {
  readonly root: Phaser.GameObjects.Container;
  private shade: Phaser.GameObjects.Rectangle;
  private done = false;
  private busy = false;
  private left = RACE_PICK_SEC;
  private bar?: Phaser.GameObjects.Rectangle;
  private cards: Phaser.GameObjects.Container[] = [];
  private openAt: number;
  private onKey: (e: KeyboardEvent) => void;

  constructor(
    private scene: Phaser.Scene,
    private w: World,
    private hooks: PickHooks,
  ) {
    this.openAt = scene.time.now;
    this.shade = dim(scene, 0.72).setDepth(800);
    this.root = scene.add.container(0, 0).setDepth(801);
    this.build();
    this.onKey = (e) => {
      const i = ['1', '2', '3'].indexOf(e.key);
      if (i >= 0) this.choose(i);
    };
    scene.input.keyboard?.on('keydown', this.onKey);
  }

  private build() {
    const { scene, w } = this;
    const { width: W, height: H } = scene.scale;
    this.root.removeAll(true);
    this.cards = [];
    const cy = H * 0.41;
    const merge = w.choices.some((c) => c.evo || c.maha);
    const key = merge
      ? 'bhoot.pick.merge'
      : w.pickKind === 'start'
        ? 'bhoot.pick.start'
        : w.pickKind === 'tohfa'
          ? 'bhoot.pick.tohfa'
          : 'bhoot.pick.level';
    const title = label(scene, W / 2, cy - 316, t(key, { n: num(w.level + 2) }), {
      size: 60,
      color: merge ? '#FFC93C' : '#FFFFFF',
      maxWidth: W - 60,
    });
    const sub = label(scene, W / 2, cy - 256, t('bhoot.pick.sub'), {
      size: 28,
      color: '#D9D2FF',
      maxWidth: W - 60,
    });
    this.root.add([title, sub]);
    title.setScale(0);
    scene.tweens.add({ targets: title, scale: 1, duration: 260, ease: 'Back.Out' });
    if (merge) Sfx.play('star', { volume: 0.7 });

    w.choices.forEach((c, i) => this.card(c, i, W / 2 + (i - 1) * 234, cy));
    this.buildStrip(cy + 338, W);

    // 换一批
    const free = w.freeRerolls;
    const by = H - 92;
    if (free > 0)
      this.root.add(
        makeButton(
          scene,
          W / 2,
          by,
          t('bhoot.pick.reroll', { n: num(free) }),
          () => {
            if (this.locked() || !w.reroll()) return;
            Sfx.play('reroll');
            this.build();
          },
          { width: 400, height: 88, style: 'secondary', fontSize: 32 },
        ),
      );
    else if (!this.hooks.race && sdkReady() && this.hooks.sunRerolls() < MAX_SUN_REROLL)
      this.root.add(
        spendButton(
          scene,
          W / 2,
          by,
          'reroll',
          this.hooks.sunRerolls() + 1,
          () => {
            if (this.locked()) return;
            this.busy = true;
            void spend('reroll', this.hooks.sunRerolls() + 1).then((r) => {
              this.busy = false;
              if (r === 'error') toast(scene, spendError());
              if (r !== 'ok' || this.done || !w.reroll(true)) return;
              this.hooks.onSunReroll();
              Sfx.play('sun_spend');
              Sfx.play('reroll');
              this.build();
            });
          },
          { width: 420, height: 88, fontSize: 32, text: t('bhoot.pick.rerollSun') },
        ),
      );
    if (this.hooks.race) {
      const bg = scene.add.rectangle(W / 2, cy - 226, 420, 12, 0x000000, 0.4);
      this.bar = scene.add.rectangle(W / 2 - 210, cy - 226, 420, 12, 0xffc93c).setOrigin(0, 0.5);
      this.root.add([bg, this.bar]);
    }
  }

  private card(c: Card, i: number, x: number, y: number) {
    const { scene } = this;
    const color = RARE_COLOR[c.rarity];
    const box = scene.add.container(x, y);
    const glow = scene.add
      .image(0, 0, 'fx-halo')
      .setDisplaySize(330, 460)
      .setTint(color)
      .setAlpha(c.evo || c.maha ? 0.75 : 0.35)
      .setBlendMode(Phaser.BlendModes.ADD);
    box.add(glow);
    if (c.evo || c.maha) {
      const rays = scene.add
        .image(0, -60, 'fx-rays')
        .setScale(0.95)
        .setTint(color)
        .setAlpha(0.8)
        .setBlendMode(Phaser.BlendModes.ADD);
      box.add(rays);
      scene.tweens.add({ targets: rays, angle: 360, duration: 9000, repeat: -1 });
      scene.tweens.add({ targets: glow, alpha: 0.4, duration: 480, yoyo: true, repeat: -1 });
    }
    box.add(scene.add.image(0, 0, AU, `card_${c.rarity}`));
    const icon = scene.add.image(0, -68, AU, `sk_${c.id}`);
    icon.setScale(c.maha ? 0.85 : 1);
    box.add(icon);
    scene.tweens.add({
      targets: icon,
      y: -74,
      duration: 900 + i * 120,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    box.add(
      label(scene, 0, 50, t(`bhoot.sk.${c.id}.n`), {
        size: 29,
        color: INK,
        stroke: false,
        maxWidth: 156,
      }),
    );
    if (c.evo || c.maha) {
      // 材料：A + B
      const def = isMaha(c.id) ? MAHAS[c.id] : EVOS[c.id as keyof typeof EVOS];
      box.add([
        this.icon(def.a, -36, 98, 52),
        label(scene, 0, 98, '+', { size: 28, color: INK, stroke: false }),
        this.icon(def.b, 36, 98, 52),
      ]);
    } else {
      const s = SKILLS[c.id as SkillId];
      if (s.max > 0) {
        const plus = c.level - this.w.lv(s.id);
        const g = scene.add.graphics();
        for (let k = 0; k < MAX_LV; k++) {
          const px = (k - 2) * 25;
          const lit = k < c.level;
          const fresh = lit && k >= c.level - plus;
          g.fillStyle(lit ? (fresh ? 0xff9f1c : 0x5bba47) : 0xd9cdb0, 1).fillCircle(px, 88, 9);
          g.lineStyle(2.5, 0x1d2b53, 1).strokeCircle(px, 88, 9);
        }
        box.add(g);
      }
      const tag =
        c.level - this.w.lv(s.id) > 1
          ? '+2!'
          : c.isNew
            ? t('bhoot.pick.new')
            : c.level >= MAX_LV
              ? 'MAX'
              : t('td.lv', { n: num(c.level) });
      box.add(
        label(scene, 0, 120, tag, {
          size: 24,
          color: tag === '+2!' || tag === 'MAX' ? '#E0482A' : c.isNew ? '#E84A7F' : '#5a6690',
          stroke: false,
          maxWidth: 150,
        }),
      );
    }
    // 说明写在卡片下面，字才够大
    box.add(
      label(scene, 0, 186, t(`bhoot.sk.${c.id}.d`), {
        size: 25,
        color: '#FFF4DC',
        wrap: 222,
        strokeThickness: 4,
      }).setOrigin(0.5, 0),
    );
    // 推进哪个合成
    if (c.hint) {
      const hint = scene.add.container(0, -182);
      const g = scene.add.graphics();
      g.fillStyle(c.hint.ready ? 0xffc93c : 0x3a2f7a, 1).fillRoundedRect(-82, -24, 164, 48, 24);
      g.lineStyle(3, c.hint.maha ? 0xff7be0 : 0xffc93c, 1).strokeRoundedRect(-82, -24, 164, 48, 24);
      hint.add([
        g,
        this.icon(c.hint.id, -56, 0, 50),
        label(
          scene,
          18,
          0,
          c.hint.ready ? t('bhoot.pick.ready') : t('bhoot.pick.more', { n: num(c.hint.left) }),
          {
            size: 22,
            color: c.hint.ready ? INK : '#FFF4DC',
            stroke: false,
            maxWidth: 108,
          },
        ),
      ]);
      box.add(hint);
      if (c.hint.ready)
        scene.tweens.add({ targets: hint, scale: 1.1, duration: 360, yoyo: true, repeat: -1 });
    }
    box.setSize(224, 440).setInteractive({ useHandCursor: true });
    box.on('pointerup', () => this.choose(i));
    box.setScale(0, 1).setAlpha(0);
    scene.tweens.add({
      targets: box,
      scaleX: 1,
      alpha: 1,
      duration: 240,
      delay: 60 + i * 80,
      ease: 'Back.Out',
      onStart: () => Sfx.play('card', { volume: 0.5, rate: 1 + i * 0.08 }),
    });
    this.cards.push(box);
    this.root.add(box);
  }

  private icon(id: string, x: number, y: number, size: number): Img {
    const im = this.scene.add.image(x, y, AU, `sk_${id}`);
    return im.setScale(size / im.height);
  }

  /** 底下一条：已有技能 + 离得最近的合成。 */
  private buildStrip(y: number, W: number) {
    const { scene, w } = this;
    const H = scene.scale.height;
    y = Math.min(Math.max(y, H * 0.41 + 330), H - 400);
    const own = [
      ...SKILL_IDS.filter((id) => w.lv(id) > 0 && SKILLS[id].max > 0).map((id) => ({
        id: id as string,
        tag: `${w.lv(id)}`,
      })),
      ...Object.keys(w.build.evo).map((id) => ({ id, tag: '★' })),
      ...Object.keys(w.build.maha).map((id) => ({ id, tag: '♛' })),
    ];
    if (!own.length) return;
    const g = scene.add.graphics();
    g.fillStyle(0x1a1444, 0.88).fillRoundedRect(24, y, W - 48, 236, 26);
    g.lineStyle(3, 0x6a5cc0, 1).strokeRoundedRect(24, y, W - 48, 236, 26);
    this.root.add(g);
    const step = Math.min(66, (W - 100) / Math.max(1, own.length));
    const x0 = W / 2 - ((own.length - 1) * step) / 2;
    own.forEach((o, i) => {
      this.root.add(this.icon(o.id, x0 + i * step, y + 44, Math.min(60, step + 4)));
      this.root.add(
        label(scene, x0 + i * step + 18, y + 66, o.tag, {
          size: 22,
          color: o.tag.length > 1 || Number(o.tag) >= 5 ? '#FFC93C' : '#FFFFFF',
        }),
      );
    });
    // 最近的两个合成配方
    const steps = nextMerges(w.build, 2);
    steps.forEach((s, i) => {
      const cx = W / 2 + (i - (steps.length - 1) / 2) * 324;
      const cy = y + 156;
      const def = s.maha ? MAHAS[s.id as keyof typeof MAHAS] : EVOS[s.id as keyof typeof EVOS];
      const need = (id: string) => s.missing.find((m) => m.id === id);
      const part = (id: string, x: number) => {
        const m = need(id);
        const im = this.icon(id, x, cy - 12, 62);
        if (m && m.have === 0) im.setAlpha(0.55);
        this.root.add(im);
        const txt = m ? `${num(m.have)}/${num(m.need)}` : '✓';
        this.root.add(
          label(scene, x, cy + 34, txt, { size: 24, color: m ? '#FFFFFF' : '#8CF29A' }),
        );
      };
      part(def.a, cx - 116);
      this.root.add(label(scene, cx - 74, cy - 12, '+', { size: 30, color: '#FFF4DC' }));
      part(def.b, cx - 32);
      this.root.add(label(scene, cx + 16, cy - 12, '→', { size: 32, color: '#FFC93C' }));
      this.root.add(this.icon(s.id, cx + 78, cy - 12, 80));
      this.root.add(
        label(scene, cx + 78, cy + 42, t(`bhoot.sk.${s.id}.n`), {
          size: 21,
          color: '#FFC93C',
          maxWidth: 140,
        }),
      );
    });
  }

  private locked() {
    // 刚弹出来的 0.35 秒不接受点击：手指正在拖炮车，免得误选
    return this.done || this.busy || this.scene.time.now - this.openAt < 350;
  }

  update(dt: number) {
    if (!this.hooks.race || this.done) return;
    this.left -= dt;
    if (this.bar) this.bar.width = 420 * Math.max(0, this.left / RACE_PICK_SEC);
    if (this.left <= 0) this.choose(0, true);
  }

  private choose(i: number, force = false) {
    const c = this.w.choices[i];
    if (!c || (this.locked() && !force) || this.done) return;
    this.done = true;
    const { scene } = this;
    Sfx.play('card_pick');
    vibrate(20);
    const box = this.cards[i]!;
    ring(scene, box.x, box.y, { color: RARE_COLOR[c.rarity], to: 220, depth: 805, ms: 320 });
    this.cards.forEach((b, k) => {
      if (k === i) scene.tweens.add({ targets: b, scale: 1.12, duration: 110, yoyo: true });
      else scene.tweens.add({ targets: b, scale: 0.8, alpha: 0, duration: 150 });
    });
    this.w.choose(i);
    scene.time.delayedCall(170, () => {
      this.destroy();
      this.hooks.onPick(c);
    });
  }

  destroy() {
    this.done = true;
    this.scene.input.keyboard?.off('keydown', this.onKey);
    this.shade.destroy();
    this.root.destroy();
  }
}

/** 合成演出：两个材料图标飞到中间撞在一起 → 闪白爆开 → 新图标 + 名字。点一下跳过。 */
export function mergeCeremony(
  scene: Phaser.Scene,
  id: MergeId,
  opts: { first: boolean; fast: boolean; onDone: () => void },
) {
  const { width: W, height: H } = scene.scale;
  const maha = isMaha(id);
  const def = maha ? MAHAS[id] : EVOS[id as keyof typeof EVOS];
  const color = maha ? 0xc58cff : 0xffc93c;
  const cx = W / 2;
  const cy = H * 0.42;
  const k = opts.fast ? 0.5 : 1;
  const shade = dim(scene, 0.78).setDepth(820);
  const root = scene.add.container(0, 0).setDepth(821);
  const halo = scene.add
    .image(cx, cy, 'fx-soft')
    .setScale(1)
    .setTint(color)
    .setBlendMode(Phaser.BlendModes.ADD);
  root.add(halo);
  const parts = [def.a, def.b].map((p, i) => {
    const side = i ? 1 : -1;
    const im = scene.add.image(cx + side * 250, cy, AU, `sk_${p}`).setScale(0);
    root.add(im);
    scene.tweens.add({ targets: im, scale: 1.25, duration: 220 * k, ease: 'Back.Out' });
    return im;
  });
  // 绕着中心越转越快、越转越近
  const orbit = { a: 0, r: 250 };
  scene.tweens.add({
    targets: orbit,
    a: Math.PI * (maha ? 5 : 3),
    r: 0,
    delay: 220 * k,
    duration: (maha ? 900 : 620) * k,
    ease: 'Cubic.In',
    onUpdate: () =>
      parts.forEach((im, i) => {
        const a = orbit.a + (i ? 0 : Math.PI);
        im.setPosition(cx + Math.cos(a) * orbit.r, cy + Math.sin(a) * orbit.r * 0.6);
        halo.setScale(1 + (250 - orbit.r) / 60);
      }),
    onComplete: () => boom(),
  });
  Sfx.play('levelup', { rate: 0.8, volume: 0.6 });
  let ended = false;
  let ready = false;
  const end = () => {
    if (ended || !ready) return;
    ended = true;
    stopGlow?.();
    scene.tweens.add({
      targets: root,
      alpha: 0,
      duration: 160,
      onComplete: () => {
        root.destroy();
        shade.destroy();
        opts.onDone();
      },
    });
  };
  let stopGlow: (() => void) | undefined;
  const boom = () => {
    parts.forEach((p) => p.destroy());
    Sfx.play(maha ? 'maha' : 'evolve');
    vibrate(maha ? [40, 40, 90] : 50);
    flash(scene, { color: 0xffffff, alpha: 0.85, ms: 260, depth: 830 });
    shake(scene, { intensity: maha ? 0.016 : 0.009, ms: maha ? 420 : 240 });
    for (let i = 0; i < (maha ? 4 : 2); i++)
      scene.time.delayedCall(i * 110, () =>
        ring(scene, cx, cy, {
          color: i % 2 ? 0xffffff : color,
          from: 60,
          to: 300 + i * 60,
          depth: 822,
          ms: 560,
        }),
      );
    burst(
      scene,
      cx,
      cy,
      'fx-star',
      maha ? 46 : 26,
      {
        tint: maha ? [0xc58cff, 0xff7be0, 0xffc93c, 0xffffff] : [0xffc93c, 0xff9f1c, 0xffffff],
        speed: { min: 200, max: maha ? 860 : 620 },
        lifespan: 900,
      },
      823,
    );
    const rays = scene.add
      .image(cx, cy, 'fx-rays')
      .setTint(color)
      .setScale(maha ? 2.2 : 1.6)
      .setAlpha(0.9)
      .setBlendMode(Phaser.BlendModes.ADD);
    root.add(rays);
    scene.tweens.add({ targets: rays, angle: 180, duration: 6000 });
    const icon = scene.add.image(cx, cy, AU, `sk_${id}`).setScale(0.2);
    root.add(icon);
    scene.tweens.add({ targets: icon, scale: maha ? 1.75 : 1.55, duration: 380, ease: 'Back.Out' });
    stopGlow = glowPulse(icon, { color, scale: 1.3, alpha: 0.7 });
    const add = (y: number, s: string, size: number, col: string, delay: number, wrap?: number) => {
      const tx = label(scene, cx, y, s, {
        size,
        color: col,
        ...(wrap ? { wrap } : { maxWidth: W - 60 }),
      });
      const base = tx.scale;
      tx.setScale(0);
      root.add(tx);
      scene.tweens.add({ targets: tx, scale: base, delay, duration: 260, ease: 'Back.Out' });
    };
    add(
      cy - 250,
      t(maha ? 'bhoot.pick.maha' : 'bhoot.pick.evo'),
      48,
      maha ? '#FF9BE8' : '#FFE08A',
      80,
    );
    add(cy + 200, t(`bhoot.sk.${id}.n`), 72, '#FFFFFF', 160);
    add(cy + 290, t(`bhoot.sk.${id}.d`), 30, '#FFF4DC', 240, W - 120);
    if (opts.first) add(cy - 316, t('bhoot.pick.first'), 30, '#8CF29A', 320);
    scene.time.delayedCall(350 * k, () => (ready = true));
    scene.time.delayedCall((maha ? 2600 : 1900) * k, end);
  };
  shade.on('pointerup', end);
}
