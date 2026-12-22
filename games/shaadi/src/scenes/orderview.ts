/**
 * 顶部三张订单卡：亲戚头像 + 要的物品（棋盘上有了就打勾）+ 奖励；凑齐时换成发光的 card_ready
 * 并出现"交付"按钮。交付时头像换成开心表情、卡片跳一下飞走，新卡从上面落下。
 * 剧情棋盘和好友对战共用（对战没有换订单按钮）。
 */
import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { floatText } from '../../../_kit/src/fx';
import { glowPulse, pressFx, ring } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { label } from '../../../_kit/src/ui';
import type { Order } from '../logic/orders';
import { ATLAS, GOLD_N, itemImage } from './art';

export interface OrderModel {
  orders(): ReadonlyArray<Order | null>;
  status(slot: number): { cells: number[]; ready: boolean } | null;
  /** 卡片底部的奖励（星星 + 金币，或对战的分数） */
  reward(o: Order): Array<{ frame: string; n: number }>;
}

export interface OrderHooks {
  onDeliver(slot: number): void;
  /** 有就显示换订单按钮 */
  onReroll?(slot: number): void;
  /** 点了卡片上的物品：看合成链 */
  onNeed?(slot: number, need: number): void;
}

interface Card {
  c: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Image;
  avatar: Phaser.GameObjects.Image;
  ticks: Phaser.GameObjects.Image[];
  needs: Phaser.GameObjects.Image[];
  btn: Phaser.GameObjects.Container;
  reward: Phaser.GameObjects.Container;
  reroll?: Phaser.GameObjects.Container;
  glowOff: (() => void) | null;
  orderId: number;
  ready: boolean;
}

export class OrderView {
  private cards: Card[] = [];
  readonly xs: number[];
  private busy = new Set<number>();

  constructor(
    private scene: Phaser.Scene,
    private model: OrderModel,
    readonly y: number,
    private hooks: OrderHooks,
  ) {
    const W = scene.scale.width;
    const gap = Math.min(234, (W - 12) / 3);
    this.xs = [W / 2 - gap, W / 2, W / 2 + gap];
    this.model.orders().forEach((_, i) => this.cards.push(this.makeCard(i)));
    this.refresh();
  }

  pos(slot: number) {
    return { x: this.xs[slot] ?? 0, y: this.y };
  }

  private makeCard(slot: number): Card {
    const s = this.scene;
    const o = this.model.orders()[slot] ?? null;
    const c = s.add.container(this.xs[slot]!, this.y).setDepth(640);
    const bg = s.add.image(0, 0, ATLAS, 'card');
    const shadow = s.add.ellipse(4, 92, 190, 26, 0x1d2b53, 0.25);
    const avatar = s.add.image(-72, -58, ATLAS, o ? `p_${o.person}` : 'p_dadi').setScale(0.44);
    c.add([shadow, bg, avatar]);
    const card: Card = {
      c,
      bg,
      avatar,
      ticks: [],
      needs: [],
      btn: s.add.container(0, 74),
      reward: s.add.container(14, 62),
      glowOff: null,
      orderId: o?.id ?? -1,
      ready: false,
    };
    if (o) {
      const n = o.needs.length;
      const size = n >= 3 ? 56 : 66;
      const gap = n >= 3 ? 60 : 74;
      o.needs.forEach((nd, k) => {
        const x = (k - (n - 1) / 2) * gap + 8;
        const y = 4;
        const dot = s.add.circle(x, y, size * 0.5, 0xffffff, 0.55);
        const img = itemImage(s, x, y, `${nd.chain}_${nd.tier}`, size * 1.05);
        const tick = s.add.image(x + size * 0.36, y - size * 0.32, ATLAS, 'tick').setScale(0.42);
        tick.setVisible(false);
        c.add([dot, img, tick]);
        card.needs.push(img);
        card.ticks.push(tick);
        if (this.hooks.onNeed) {
          img.setInteractive({ useHandCursor: true });
          img.on('pointerup', () => this.hooks.onNeed?.(slot, k));
        }
      });
      // 奖励
      const items = this.model.reward(o);
      let x = 0;
      const parts: Phaser.GameObjects.GameObject[] = [];
      for (const it of items) {
        const ic = s.add.image(x, 0, ATLAS, it.frame).setScale(0.3);
        const tx = label(s, x + 16, 0, num(it.n), {
          size: 22,
          color: '#FFFFFF',
          strokeThickness: 5,
        }).setOrigin(0, 0.5);
        parts.push(ic, tx);
        x += 26 + tx.width + 14;
      }
      card.reward.add(parts);
      card.reward.x = 8 - (x - 14) / 2 + 10;
      c.add(card.reward);
    }
    // 交付按钮
    const bw = 150;
    const g = s.add.graphics();
    g.fillStyle(0x1d2b53, 1).fillRoundedRect(-bw / 2 - 3, -22, bw + 6, 50, 24);
    g.fillGradientStyle(0x7ed957, 0x7ed957, 0x3f9a2f, 0x3f9a2f, 1).fillRoundedRect(
      -bw / 2,
      -20,
      bw,
      44,
      22,
    );
    g.fillStyle(0xffffff, 0.35).fillRoundedRect(-bw / 2 + 10, -16, bw - 20, 12, 6);
    const bt = label(s, 0, 1, t('shaadi.deliver'), {
      size: 26,
      color: '#FFFFFF',
      maxWidth: bw - 16,
    });
    card.btn.add([g, bt]);
    card.btn.setSize(bw + 20, 60).setVisible(false);
    c.add(card.btn);
    pressFx(card.btn, () => this.hooks.onDeliver(slot));
    // 换订单
    if (this.hooks.onReroll && o) {
      const rr = s.add.container(88, -66);
      const rb = s.add.image(0, 0, ATLAS, 'tool_swap').setScale(0.42);
      rr.add(rb);
      rr.setSize(56, 56);
      pressFx(rr, () => this.hooks.onReroll?.(slot));
      c.add(rr);
      card.reroll = rr;
    }
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerup', () => {
      if (card.ready) this.hooks.onDeliver(slot);
    });
    return card;
  }

  /** 打勾 / 能不能交付 */
  refresh() {
    this.cards.forEach((card, slot) => {
      if (this.busy.has(slot)) return;
      const st = this.model.status(slot);
      if (!st) return;
      st.cells.forEach((cell, k) => {
        const tk = card.ticks[k];
        if (!tk) return;
        const on = cell >= 0;
        if (on && !tk.visible) {
          tk.setVisible(true).setScale(0);
          this.scene.tweens.add({ targets: tk, scale: 0.42, duration: 260, ease: 'Back.Out' });
        } else if (!on) tk.setVisible(false);
      });
      if (st.ready !== card.ready) {
        card.ready = st.ready;
        card.bg.setFrame(st.ready ? 'card_ready' : 'card');
        card.btn.setVisible(st.ready);
        card.reward.setVisible(!st.ready);
        card.glowOff?.();
        card.glowOff = null;
        if (st.ready) {
          card.btn.setScale(0);
          this.scene.tweens.add({ targets: card.btn, scale: 1, duration: 300, ease: 'Back.Out' });
          card.glowOff = glowPulse(card.bg, { color: 0x9cff7a, scale: 1.25, ms: 900, alpha: 0.75 });
          this.scene.tweens.add({
            targets: card.c,
            scale: { from: 1.08, to: 1 },
            duration: 300,
            ease: 'Back.Out',
          });
          Sfx.play('star', { volume: 0.45, rate: 1.3 });
        }
      }
    });
  }

  /** 交付动画：开心表情 + 跳一下 + 飞走，onGone 之后调 replace(slot) 上新卡 */
  delivered(slot: number, onGone?: () => void) {
    const card = this.cards[slot];
    if (!card) return;
    const s = this.scene;
    this.busy.add(slot);
    card.glowOff?.();
    card.glowOff = null;
    card.avatar.setFrame(`${card.avatar.frame.name.replace('_happy', '')}_happy`);
    s.tweens.add({
      targets: card.avatar,
      scale: { from: 0.6, to: 0.44 },
      duration: 320,
      ease: 'Back.Out',
    });
    card.btn.setVisible(false);
    ring(s, card.c.x, card.c.y, { color: 0x9cff7a, from: 40, to: 170, ms: 500 });
    floatText(s, card.c.x, card.c.y - 70, t('shaadi.thanks'), {
      size: 30,
      color: '#FFE27A',
      depth: 905,
    });
    s.tweens.add({
      targets: card.c,
      y: card.c.y - 22,
      duration: 160,
      yoyo: true,
      ease: 'Quad.Out',
      delay: 380,
    });
    s.tweens.add({
      targets: card.c,
      y: card.c.y - 260,
      alpha: 0,
      scale: 0.6,
      delay: 900,
      duration: 320,
      ease: 'Cubic.In',
      onComplete: () => {
        card.c.destroy();
        onGone?.();
      },
    });
  }

  /** 换上第 slot 张的新订单（从上面落下来） */
  replace(slot: number, rerolled = false) {
    const old = this.cards[slot];
    if (old && old.c.active) {
      old.glowOff?.();
      if (rerolled) {
        const oc = old.c;
        this.scene.tweens.add({
          targets: oc,
          scaleX: 0,
          duration: 140,
          ease: 'Cubic.In',
          onComplete: () => oc.destroy(),
        });
      } else old.c.destroy();
    }
    const card = this.makeCard(slot);
    this.cards[slot] = card;
    this.busy.delete(slot);
    if (rerolled) {
      card.c.scaleX = 0;
      this.scene.tweens.add({
        targets: card.c,
        scaleX: 1,
        delay: 140,
        duration: 220,
        ease: 'Back.Out',
      });
    } else {
      card.c.y = this.y - 220;
      card.c.setAlpha(0);
      this.scene.tweens.add({
        targets: card.c,
        y: this.y,
        alpha: 1,
        duration: 420,
        ease: 'Back.Out',
      });
    }
    Sfx.play('order_new', { volume: 0.55 });
    this.refresh();
  }

  /** 换订单按钮上的小字（免费倒计时） */
  setRerollText(text: string, free: boolean) {
    for (const card of this.cards) {
      if (!card.reroll) continue;
      let tx = card.reroll.getData('tx') as Phaser.GameObjects.Text | undefined;
      if (!tx) {
        tx = label(this.scene, 0, 26, '', { size: 15, color: '#FFFFFF', strokeThickness: 4 });
        card.reroll.add(tx);
        card.reroll.setData('tx', tx);
      }
      tx.setText(text).setColor(free ? '#B8FF9C' : '#FFFFFF');
    }
  }

  card(slot: number) {
    return this.cards[slot]?.c ?? null;
  }

  isReady(slot: number) {
    return this.cards[slot]?.ready === true;
  }

  get gold() {
    return GOLD_N;
  }
}
