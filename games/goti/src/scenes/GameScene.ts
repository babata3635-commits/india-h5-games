import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, confetti, fadeIn, floatText, goto, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { SunSDK, sdkReady, spend } from '../../../_kit/src/sdk';
import { saveJSON } from '../../../_kit/src/storage';
import { showRevive } from '../../../_kit/src/stageui';
import { addBackground } from '../../../_kit/src/tdui';
import {
  dim,
  iconButton,
  itemChip,
  label,
  makeButton,
  makePanel,
  popIn,
  sunPill,
  toast,
} from '../../../_kit/src/ui';
import { chooseMove } from '../logic/ai';
import { HOME, LAST_TRACK, cellOf, isSafe, stackOffsets, type Pt } from '../logic/board';
import { applyResult, rankOf, resultOf, seatsForRank } from '../logic/career';
import {
  applyShield,
  createMatch,
  current,
  distinctMoves,
  isForfeit,
  legalMoves,
  move,
  passTurn,
  placements,
  playerOf,
  revivable,
  revive,
  roll,
  type GameEvent,
  type MatchState,
} from '../logic/rules';
import {
  ATLAS,
  COLOR_CSS,
  COLOR_HEX,
  HUMAN_AV,
  MAX_REROLL,
  MAX_REVIVE,
  MAX_SHIELD,
  RIVALS,
  SAVE_KEY,
} from '../def';
import { loadSave } from './MenuScene';

const HUMAN = 0;
const HOP_MS = 115;
/** 人类掷完骰只有一种走法时，等这么久自动走（期间可以点重掷）。 */
const AUTO_MS = 900;

interface Seat {
  color: number;
  name: string;
  av: string;
  card: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Graphics;
  die: Phaser.GameObjects.Image;
  dots: Phaser.GameObjects.Image[];
}

type Choice = { k: 'move'; token: number } | { k: 'reroll' } | { k: 'auto' };

/** Goti Raja 对局：掷骰、走子动画、吃子、Sun 道具（重掷 / 护盾 / 复活）。 */
export class GameScene extends Phaser.Scene {
  private s!: MatchState;
  private tokensN: 2 | 4 = 4;
  private bx = 0;
  private by = 0;
  private cs = 46;
  private gotis = new Map<string, Phaser.GameObjects.Image>();
  private bubbles = new Map<string, Phaser.GameObjects.Image>();
  private seats = new Map<number, Seat>();
  private rings: Phaser.GameObjects.Image[] = [];
  private status!: Phaser.GameObjects.Text;
  private hand!: Phaser.GameObjects.Image;
  private rerollChip?: ReturnType<typeof itemChip>;
  private shieldChip?: ReturnType<typeof itemChip>;
  private rerolls = 0;
  private shields = 0;
  private revives = 0;
  private shieldMode = false;
  private busy = false;
  private ended = false;
  private seenJodi = false;
  /** 当前等待人类输入的回调。 */
  private waitRoll: (() => void) | null = null;
  private waitChoice: ((c: Choice) => void) | null = null;
  private selectable: number[] = [];
  private rank = 0;

  constructor() {
    super('Game');
  }

  init(data: { tokens?: 2 | 4; resume?: boolean }) {
    this.tokensN = data.tokens === 2 ? 2 : 4;
    this.gotis = new Map();
    this.bubbles = new Map();
    this.seats = new Map();
    this.rings = [];
    this.rerolls = this.shields = this.revives = 0;
    this.shieldMode = false;
    this.busy = false;
    this.ended = false;
    this.seenJodi = false;
    this.waitRoll = null;
    this.waitChoice = null;
    this.selectable = [];
    const save = loadSave();
    this.rank = rankOf(save.trophies).id;
    if (data.resume && save.resume && save.resume.phase !== 'over') {
      this.s = save.resume;
      this.tokensN = this.s.tokens;
    } else {
      this.s = createMatch({
        seats: seatsForRank(this.rank, HUMAN),
        tokens: this.tokensN,
        seed: (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0,
      });
    }
  }

  create() {
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this, 'bg_goti');
    this.add.rectangle(0, 0, W, H, 0x120c2a, 0.3).setOrigin(0);
    Sfx.music();

    // 棋盘：宽度铺满，竖直方向放在两排玩家卡中间
    const B = W - 20;
    this.cs = B / 15;
    this.bx = (W - B) / 2;
    const free = H - 260 - 330;
    this.by = 230 + Math.max(0, (free - B) / 2);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.35).fillRoundedRect(this.bx - 4, this.by + 6, B + 8, B + 8, 28);
    g.fillStyle(0x8a5a35, 1).fillRoundedRect(this.bx - 8, this.by - 8, B + 16, B + 16, 30);
    g.lineStyle(4, INK_N, 1).strokeRoundedRect(this.bx - 8, this.by - 8, B + 16, B + 16, 30);
    this.add.image(this.bx, this.by, 'board').setOrigin(0).setDisplaySize(B, B);

    this.buildSeats();
    for (const p of this.s.players)
      for (let i = 0; i < this.s.tokens; i++) {
        const img = this.add
          .image(0, 0, ATLAS, `goti_${p.color}`)
          .setOrigin(0.5, 0.86)
          .setScale(this.tokScale());
        this.gotis.set(key(p.color, i), img);
        if (p.shield[i]! > 0) this.addBubble(p.color, i);
      }
    this.layout(false);

    this.status = label(this, W / 2, this.by + B + 150, '', {
      size: 30,
      color: '#FFF4DC',
      maxWidth: W - 60,
    });
    this.hand = this.add.image(0, 0, 'fx-arrow').setScale(0.4).setDepth(700).setVisible(false);
    this.buildHud();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onBoardTap(p.x, p.y));
    if (loadSave().matches === 0 && this.s.rollNo === 0)
      this.time.delayedCall(400, () => toast(this, t('goti.tutorial'), 4200));
    this.time.delayedCall(450, () => void this.loop());
  }

  // ───────────────────────── 坐标与布局

  private tokScale() {
    return (this.cs * 1.32) / 88;
  }

  private px(p: Pt) {
    return { x: this.bx + p.x * this.cs, y: this.by + p.y * this.cs };
  }

  /** 按格子分组，同格的子扇开并缩小。 */
  private layout(animate = true) {
    const groups = new Map<string, { color: number; token: number; pt: Pt }[]>();
    for (const p of this.s.players)
      p.pos.forEach((pr, i) => {
        const pt = cellOf(p.color, pr, i);
        const k =
          pr < 0 || pr >= HOME ? `${p.color}:${i}:${pr}` : `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`;
        const arr = groups.get(k) ?? [];
        arr.push({ color: p.color, token: i, pt });
        groups.set(k, arr);
      });
    for (const arr of groups.values()) {
      const offs = stackOffsets(arr.length);
      const sc =
        this.tokScale() * (arr.length > 1 ? 0.72 : 1) * (this.posOf(arr[0]!) >= HOME ? 0.62 : 1);
      arr.forEach((it, i) => {
        const img = this.gotis.get(key(it.color, it.token))!;
        const o = offs[i]!;
        const { x, y } = this.px({ x: it.pt.x + o.x, y: it.pt.y + o.y + 0.28 });
        img.setDepth(100 + y / 10);
        const bub = this.bubbles.get(key(it.color, it.token));
        if (animate) {
          this.tweens.add({ targets: img, x, y, scale: sc, duration: 160, ease: 'Quad.Out' });
          if (bub) this.tweens.add({ targets: bub, x, y: y - this.cs * 0.42, duration: 160 });
        } else {
          img.setPosition(x, y).setScale(sc);
          bub?.setPosition(x, y - this.cs * 0.42);
        }
        bub?.setDepth(img.depth + 0.5);
      });
    }
  }

  private posOf(r: { color: number; token: number }) {
    return playerOf(this.s, r.color).pos[r.token]!;
  }

  // ───────────────────────── 玩家卡 / HUD

  private buildSeats() {
    const { width: W } = this.scale;
    const B = this.cs * 15;
    let ri = Math.floor(Math.random() * RIVALS.length);
    // 颜色 → 角落：1 左上、2 右上、0 左下、3 右下
    const corner = (c: number) => ({
      left: c === 0 || c === 1,
      top: c === 1 || c === 2,
    });
    for (const p of this.s.players) {
      const { left, top } = corner(p.color);
      const human = p.kind === 'human';
      const rv = RIVALS[ri++ % RIVALS.length]!;
      const cx = left ? 180 : W - 180;
      const cy = top ? this.by - 80 : this.by + B + 72;
      const card = this.add.container(cx, cy).setDepth(300);
      const glow = this.add.graphics();
      card.add(glow);
      const bg = this.add.graphics();
      bg.fillStyle(0x1d2b53, 0.78).fillRoundedRect(-160, -54, 320, 108, 26);
      bg.lineStyle(5, COLOR_HEX[p.color]!, 1).strokeRoundedRect(-160, -54, 320, 108, 26);
      card.add(bg);
      const avX = left ? -110 : 110;
      const dieX = left ? 108 : -108;
      const av = this.add.image(avX, 0, ATLAS, human ? HUMAN_AV : rv.av).setScale(0.74);
      card.add(av);
      const nameX = left ? -50 : 50;
      card.add(
        label(this, nameX, -18, human ? t('goti.you') : rv.name, {
          size: 28,
          color: '#FFFFFF',
          align: left ? 'left' : 'right',
          maxWidth: 110,
        }).setOrigin(left ? 0 : 1, 0.5),
      );
      const dots: Phaser.GameObjects.Image[] = [];
      for (let i = 0; i < this.s.tokens; i++) {
        const d = this.add
          .image(nameX + (left ? 1 : -1) * (12 + i * 26), 22, ATLAS, `goti_${p.color}`)
          .setScale(0.3)
          .setAlpha(0.3);
        dots.push(d);
        card.add(d);
      }
      const die = this.add
        .image(dieX, 0, ATLAS, 'die_1')
        .setScale(human ? 0.82 : 0.6)
        .setAlpha(0.35);
      card.add(die);
      if (human) {
        die.setInteractive({ useHandCursor: true });
        die.on('pointerdown', () => this.tapDie());
        av.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.tapDie());
      }
      this.seats.set(p.color, {
        color: p.color,
        name: human ? t('goti.you') : rv.name,
        av: rv.av,
        card,
        glow,
        die,
        dots,
      });
    }
    this.refreshDots();
    if (this.s.die !== null)
      this.seats.get(current(this.s).color)!.die.setFrame(`die_${this.s.die}`);
  }

  private refreshDots() {
    for (const p of this.s.players) {
      const seat = this.seats.get(p.color)!;
      p.pos.forEach((pr, i) => seat.dots[i]?.setAlpha(pr >= HOME ? 1 : 0.3));
    }
  }

  private setActive(color: number) {
    for (const seat of this.seats.values()) {
      const on = seat.color === color;
      seat.glow.clear();
      this.tweens.killTweensOf(seat.card);
      seat.card.setScale(1);
      seat.die.setAlpha(on ? 1 : 0.35);
      if (on) {
        seat.glow.fillStyle(COLOR_HEX[color]!, 0.45).fillRoundedRect(-172, -66, 344, 132, 32);
        this.tweens.add({
          targets: seat.card,
          scale: 1.05,
          duration: 380,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
      }
    }
  }

  private buildHud() {
    const { width: W, height: H } = this.scale;
    const open = bindPause(this, { home: 'Menu' });
    iconButton(this, 56, 58, 'btn_pause', open, 72).setDepth(500);
    sunPill(this, W - 236, 58).setDepth(500);
    if (!sdkReady()) return;
    const y = H - 100;
    this.rerollChip = itemChip(
      this,
      W / 2 - 90,
      y,
      'reroll',
      undefined,
      () => this.onReroll(),
      96,
    ).setDepth(500);
    this.shieldChip = itemChip(
      this,
      W / 2 + 90,
      y,
      'shield',
      undefined,
      () => this.onShieldChip(),
      96,
    ).setDepth(500);
    this.refreshChips();
  }

  private refreshChips() {
    const mine = current(this.s).kind === 'human' && !this.busy && !this.ended;
    this.rerollChip?.setEnabled(mine && this.waitChoice !== null && this.rerolls < MAX_REROLL);
    this.shieldChip?.setEnabled(
      mine && (this.waitRoll !== null || this.waitChoice !== null) && this.shields < MAX_SHIELD,
    );
  }

  // ───────────────────────── 回合循环

  private async loop() {
    while (!this.ended && this.s.phase !== 'over') {
      const cur = current(this.s);
      this.setActive(cur.color);
      if (cur.kind === 'human') await this.humanTurn();
      else await this.aiTurn();
      this.persist();
    }
  }

  private persist() {
    const save = loadSave();
    save.resume = this.s.phase === 'over' ? null : this.s;
    saveJSON(SAVE_KEY, save);
  }

  private async humanTurn() {
    if (this.s.phase === 'roll') {
      this.status.setText(t('goti.tapDice'));
      const seat = this.seats.get(HUMAN)!;
      const m = seat.card.getWorldTransformMatrix();
      this.hand
        .setPosition(m.tx + seat.die.x, m.ty - 70)
        .setVisible(true)
        .setAngle(180);
      this.tweens.add({
        targets: this.hand,
        y: this.hand.y - 16,
        duration: 380,
        yoyo: true,
        repeat: -1,
      });
      Sfx.play('turn');
      await new Promise<void>((res) => {
        this.waitRoll = res;
        this.refreshChips();
      });
      this.waitRoll = null;
      this.tweens.killTweensOf(this.hand);
      this.hand.setVisible(false);
      await this.animateRoll(HUMAN, () => roll(this.s));
    }
    for (;;) {
      if (isForfeit(this.s)) {
        this.status.setText(t('goti.tripleSix'));
        toast(this, t('goti.tripleSix'));
        await this.wait(900);
        await this.play(passTurn(this.s));
        return;
      }
      const legal = legalMoves(this.s);
      const distinct = distinctMoves(this.s);
      if (legal.length === 0) {
        const allIn = current(this.s).pos.every((p) => p < 0 || p >= HOME);
        this.status.setText(allIn ? t('goti.needSix') : t('goti.noMove'));
      } else this.status.setText(t('goti.pickGoti'));
      this.showSelectable(legal.length === 0 ? [] : distinct.length === 1 ? distinct : legal);
      const canReroll = sdkReady() && this.rerolls < MAX_REROLL;
      const c = await new Promise<Choice>((res) => {
        this.waitChoice = res;
        this.refreshChips();
        if (legal.length === 0)
          this.time.delayedCall(canReroll ? 1500 : 800, () => res({ k: 'auto' }));
        else if (distinct.length === 1) this.time.delayedCall(AUTO_MS, () => res({ k: 'auto' }));
        if (canReroll && this.rerollChip)
          this.tweens.add({
            targets: this.rerollChip,
            scale: 1.08,
            duration: 260,
            yoyo: true,
            repeat: 1,
          });
      });
      this.waitChoice = null;
      this.shieldMode = false;
      this.showSelectable([]);
      if (c.k === 'reroll') {
        const r = await this.buy('reroll');
        if (r) {
          this.rerolls++;
          await this.animateRoll(HUMAN, () => roll(this.s));
        }
        continue;
      }
      if (legal.length === 0) {
        await this.play(passTurn(this.s));
        return;
      }
      const token = c.k === 'move' ? c.token : distinct[0]!;
      await this.play(move(this.s, token));
      return;
    }
  }

  private async aiTurn() {
    this.status.setText('');
    const cur = current(this.s);
    await this.wait(380);
    if (this.s.phase === 'roll') await this.animateRoll(cur.color, () => roll(this.s));
    if (isForfeit(this.s) || legalMoves(this.s).length === 0) {
      if (isForfeit(this.s))
        floatText(this, this.cardX(cur.color), this.cardY(cur.color) - 60, '6 6 6 ✕', { size: 32 });
      await this.wait(500);
      await this.play(passTurn(this.s));
      return;
    }
    await this.wait(280);
    const token = chooseMove(this.s, cur.level ?? 'normal');
    await this.play(move(this.s, token));
    // 吃了人类的子：在对手下一次掷骰之前问要不要复活
    await this.offerRevive();
  }

  private async offerRevive() {
    const lost = revivable(this.s, HUMAN);
    if (!lost.length || this.ended || !sdkReady() || this.revives >= MAX_REVIVE) return;
    const c = lost[lost.length - 1]!;
    await new Promise<void>((res) => {
      showRevive(this, {
        title: t('goti.reviveTitle'),
        body: t('goti.reviveBody'),
        level: this.revives + 1,
        onRevive: () => {
          this.revives++;
          if (revive(this.s, c.color, c.token, c.progress)) {
            Sfx.play('shield');
            const img = this.gotis.get(key(c.color, c.token))!;
            const p = this.px(cellOf(c.color, c.progress));
            burst(
              this,
              p.x,
              p.y,
              'fx-star',
              16,
              { tint: 0xffe14d, speed: { min: 80, max: 260 } },
              800,
            );
            this.tweens.add({ targets: img, x: p.x, y: p.y, duration: 420, ease: 'Back.Out' });
            this.time.delayedCall(440, () => this.layout());
            this.refreshDots();
            this.persist();
          }
          res();
        },
        onGiveUp: res,
      });
    });
  }

  // ───────────────────────── 输入

  private tapDie() {
    if (this.waitRoll && !this.busy) this.waitRoll();
  }

  private onBoardTap(x: number, y: number) {
    if (this.busy || this.ended) return;
    if (!this.waitChoice && !(this.shieldMode && this.waitRoll)) return;
    const human = playerOf(this.s, HUMAN);
    const cand = this.shieldMode
      ? human.pos
          .map((p, i) => (p >= 0 && p <= LAST_TRACK && human.shield[i] === 0 ? i : -1))
          .filter((i) => i >= 0)
      : this.selectable;
    let best = -1;
    let bd = this.cs * 0.95;
    for (const i of cand) {
      const img = this.gotis.get(key(HUMAN, i))!;
      const d = Phaser.Math.Distance.Between(x, y, img.x, img.y - this.cs * 0.35);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best < 0) return;
    if (this.shieldMode) void this.useShield(best);
    else this.waitChoice?.({ k: 'move', token: best });
  }

  private showSelectable(tokens: number[]) {
    this.rings.forEach((r) => r.destroy());
    this.rings = [];
    this.selectable = tokens;
    for (const i of tokens) {
      const img = this.gotis.get(key(HUMAN, i))!;
      const r = this.add
        .image(img.x, img.y - this.cs * 0.1, ATLAS, 'sel_ring')
        .setScale((this.cs * 1.1) / 96)
        .setDepth(img.depth - 0.5);
      this.tweens.add({ targets: r, angle: 360, duration: 2400, repeat: -1 });
      this.tweens.add({
        targets: img,
        y: img.y - 8,
        duration: 300,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      this.rings.push(r);
    }
    if (!tokens.length) for (const img of this.gotis.values()) this.tweens.killTweensOf(img);
    if (!tokens.length) this.layout(false);
  }

  private onReroll() {
    if (this.waitChoice && !this.busy) this.waitChoice({ k: 'reroll' });
  }

  private onShieldChip() {
    if (this.busy) return;
    if (this.shieldMode) {
      this.shieldMode = false;
      this.status.setText(this.waitRoll ? t('goti.tapDice') : t('goti.pickGoti'));
      return;
    }
    const human = playerOf(this.s, HUMAN);
    const any = human.pos.some((p, i) => p >= 0 && p <= LAST_TRACK && human.shield[i] === 0);
    if (!any) {
      toast(this, t('goti.shieldNone'));
      return;
    }
    this.shieldMode = true;
    this.status.setText(t('goti.shieldPick'));
    toast(this, t('goti.shieldPick'), 1600);
  }

  private async useShield(token: number) {
    this.shieldMode = false;
    const ok = await this.buy('shield');
    if (ok && applyShield(this.s, HUMAN, token)) {
      this.shields++;
      Sfx.play('shield');
      this.addBubble(HUMAN, token);
      this.layout(false);
      const img = this.gotis.get(key(HUMAN, token))!;
      floatText(this, img.x, img.y - 40, t('goti.shielded'), { size: 28, color: '#7FD1F2' });
      this.persist();
    }
    this.status.setText(this.waitRoll ? t('goti.tapDice') : t('goti.pickGoti'));
    this.refreshChips();
  }

  private addBubble(color: number, token: number) {
    const k = key(color, token);
    if (this.bubbles.has(k)) return;
    const b = this.add.image(0, 0, ATLAS, 'shield_bub').setScale((this.cs * 1.3) / 100);
    this.tweens.add({ targets: b, alpha: 0.6, duration: 700, yoyo: true, repeat: -1 });
    this.bubbles.set(k, b);
  }

  private async buy(item: 'reroll' | 'shield'): Promise<boolean> {
    this.busy = true;
    this.refreshChips();
    const r = await spend(item);
    this.busy = false;
    if (r === 'ok') Sfx.play('sun_spend');
    else if (r === 'error') toast(this, t('spend.error'));
    this.refreshChips();
    return r === 'ok';
  }

  // ───────────────────────── 动画

  private wait(ms: number) {
    return new Promise<void>((res) => this.time.delayedCall(ms, res));
  }

  private tween(cfg: Phaser.Types.Tweens.TweenBuilderConfig) {
    return new Promise<void>((res) => this.tweens.add({ ...cfg, onComplete: () => res() }));
  }

  private cardX(color: number) {
    return this.seats.get(color)!.card.x;
  }
  private cardY(color: number) {
    return this.seats.get(color)!.card.y;
  }

  /** 骰子在玩家卡上翻滚，结束时显示 doRoll() 的点数。 */
  private async animateRoll(color: number, doRoll: () => number) {
    this.busy = true;
    this.refreshChips();
    const seat = this.seats.get(color)!;
    const die = seat.die;
    const base = color === HUMAN ? 0.82 : 0.6;
    Sfx.play('roll');
    const v = doRoll();
    for (let i = 0; i < 6; i++) {
      die.setFrame(`die_spin_${i % 3}`).setAngle(Phaser.Math.Between(-40, 40));
      die.setScale(base * (1.1 + (i % 2) * 0.1));
      await this.wait(55);
    }
    die.setFrame(`die_${v}`).setAngle(0);
    await this.tween({
      targets: die,
      scale: { from: base * 1.35, to: base },
      duration: 220,
      ease: 'Back.Out',
    });
    if (v === 6) Sfx.play('six', { volume: 0.6 });
    this.busy = false;
    return v;
  }

  private async hop(img: Phaser.GameObjects.Image, to: Pt, lift: number, ms: number) {
    const from = { x: img.x, y: img.y };
    const dst = this.px({ x: to.x, y: to.y + 0.28 });
    const sc = this.tokScale();
    img.setDepth(400);
    const o = { t: 0 };
    await this.tween({
      targets: o,
      t: 1,
      duration: ms,
      onUpdate: () => {
        img.x = Phaser.Math.Linear(from.x, dst.x, o.t);
        img.y = Phaser.Math.Linear(from.y, dst.y, o.t) - Math.sin(o.t * Math.PI) * lift;
        img.setScale(sc * (1 + Math.sin(o.t * Math.PI) * 0.15));
      },
    });
    const bub = this.bubbles.get([...this.gotis.entries()].find(([, v]) => v === img)![0]);
    bub?.setPosition(img.x, img.y - this.cs * 0.42);
  }

  /** 按顺序播 move/passTurn 返回的事件。 */
  private async play(evs: GameEvent[]) {
    this.busy = true;
    this.refreshChips();
    for (const e of evs) {
      switch (e.t) {
        case 'move': {
          const img = this.gotis.get(key(e.color, e.token))!;
          if (e.exit) {
            Sfx.play('exit');
            await this.hop(img, cellOf(e.color, 0), this.cs * 1.4, 300);
          } else
            for (const p of e.path) {
              await this.hop(img, cellOf(e.color, p, e.token), this.cs * 0.5, HOP_MS);
              Sfx.play('hop', { rate: 0.9 + Math.random() * 0.2 });
            }
          if (e.to <= LAST_TRACK && isSafe(e.color, e.to) && e.color === HUMAN)
            floatText(this, img.x, img.y - 50, t('goti.safe'), {
              size: 24,
              color: '#FFE14D',
              rise: 50,
            });
          break;
        }
        case 'capture': {
          const vic = this.gotis.get(key(e.victim, e.victimToken))!;
          Sfx.play('capture');
          vibrate(60);
          this.cameras.main.shake(140, 0.006);
          const sk = this.add
            .image(vic.x, vic.y - 20, ATLAS, 'skull')
            .setDepth(800)
            .setScale(0.3);
          this.tweens.add({
            targets: sk,
            scale: 1.3,
            alpha: 0,
            duration: 500,
            onComplete: () => sk.destroy(),
          });
          burst(
            this,
            vic.x,
            vic.y - 20,
            'fx-star',
            18,
            { tint: COLOR_HEX[e.victim], speed: { min: 120, max: 380 } },
            800,
          );
          const home = this.px({
            ...cellOf(e.victim, -1, e.victimToken),
            y: cellOf(e.victim, -1, e.victimToken).y + 0.28,
          });
          vic.setDepth(450);
          await this.tween({
            targets: vic,
            x: home.x,
            y: home.y,
            angle: 720,
            duration: 520,
            ease: 'Cubic.Out',
          });
          vic.setAngle(0);
          if (e.victim === HUMAN) {
            Sfx.play('captured');
            toast(this, t('goti.captured', { name: this.seats.get(e.color)!.name }), 1500);
          } else if (e.color === HUMAN)
            floatText(this, home.x, home.y - 50, '+40', { size: 36, color: '#FFE14D' });
          break;
        }
        case 'jodi':
          if (e.color === HUMAN && !this.seenJodi) {
            this.seenJodi = true;
            toast(this, t('goti.jodi'), 1600);
          }
          Sfx.play('block', { volume: 0.5 });
          break;
        case 'home': {
          const img = this.gotis.get(key(e.color, e.token))!;
          this.layout();
          Sfx.play('home');
          const c = this.px({ x: 7.5, y: 7.5 });
          burst(
            this,
            c.x,
            c.y,
            'fx-star',
            22,
            { tint: COLOR_HEX[e.color], speed: { min: 100, max: 360 } },
            800,
          );
          if (e.color === HUMAN)
            floatText(this, c.x, c.y - 40, '+100', { size: 40, color: '#FFE14D' });
          void img;
          this.refreshDots();
          break;
        }
        case 'tripleSix':
          Sfx.play('block');
          break;
        case 'shieldEnd': {
          const k = key(e.color, e.token);
          this.bubbles.get(k)?.destroy();
          this.bubbles.delete(k);
          break;
        }
        case 'extra': {
          const msg =
            e.why === 'six'
              ? 'goti.extraSix'
              : e.why === 'capture'
                ? 'goti.extraCapture'
                : 'goti.extraHome';
          if (e.color === HUMAN) this.status.setText(t(msg));
          floatText(this, this.cardX(e.color), this.cardY(e.color) - 70, t(msg), {
            size: 26,
            color: COLOR_CSS[e.color],
            rise: 40,
          });
          break;
        }
        case 'pass':
          break;
        case 'win':
          this.layout();
          await this.wait(600);
          this.finish();
          break;
      }
    }
    this.layout();
    this.busy = false;
    this.refreshChips();
  }

  // ───────────────────────── 结算

  private finish() {
    if (this.ended) return;
    this.ended = true;
    const { width: W, height: H } = this.scale;
    const r = resultOf(this.s, HUMAN);
    const sum = applyResult(loadSave(), r, true);
    saveJSON(SAVE_KEY, sum.save);
    const level = sum.rankAfter.id + 1;
    SunSDK.reportProgress({ level, score: sum.score });
    SunSDK.gameOver({ level, score: sum.score });
    if (r.won) {
      Sfx.play('win');
      confetti(this, 120);
    } else Sfx.play('lose', { volume: 0.7 });

    dim(this, 0.6).setDepth(800);
    const panel = this.add.container(W / 2, H / 2).setDepth(801);
    const ph = 360 + this.s.players.length * 86;
    panel.add(makePanel(this, 620, ph));
    let y = -ph / 2 + 70;
    if (r.won) panel.add(this.add.image(0, y - 70, ATLAS, 'crown').setScale(1.1));
    panel.add(
      label(
        this,
        0,
        y,
        r.won ? t('goti.win') : t('goti.wonBy', { name: this.seats.get(this.s.winner!)!.name }),
        {
          size: 48,
          color: INK,
          stroke: false,
          maxWidth: 540,
        },
      ),
    );
    y += 80;
    for (const pl of placements(this.s)) {
      const seat = this.seats.get(pl.color)!;
      const row = this.add.container(0, y);
      const bg = this.add.graphics();
      bg.fillStyle(COLOR_HEX[pl.color]!, pl.color === HUMAN ? 0.35 : 0.15).fillRoundedRect(
        -270,
        -36,
        540,
        72,
        20,
      );
      row.add(bg);
      row.add(
        label(this, -232, 0, t(`goti.p${pl.place}`), { size: 28, color: INK, stroke: false }),
      );
      row.add(
        this.add.image(-160, 0, ATLAS, pl.color === HUMAN ? HUMAN_AV : seat.av).setScale(0.5),
      );
      row.add(
        label(this, -110, 0, seat.name, {
          size: 30,
          color: INK,
          stroke: false,
          align: 'left',
        }).setOrigin(0, 0.5),
      );
      for (let i = 0; i < this.s.tokens; i++)
        row.add(
          this.add
            .image(110 + i * 34, 0, ATLAS, `goti_${pl.color}`)
            .setScale(0.36)
            .setAlpha(i < pl.home ? 1 : 0.25),
        );
      panel.add(row);
      y += 86;
    }
    y += 10;
    const tro = sum.trophyDelta;
    panel.add(this.add.image(-150, y, ATLAS, 'trophy').setScale(0.55));
    panel.add(
      label(
        this,
        -110,
        y,
        tro >= 0 ? t('goti.trophyUp', { n: num(tro) }) : t('goti.trophyDown', { n: num(tro) }),
        {
          size: 32,
          color: tro >= 0 ? '#2FAE66' : '#E8423F',
          stroke: false,
          align: 'left',
        },
      ).setOrigin(0, 0.5),
    );
    panel.add(
      label(this, 170, y, `${t('common.score')}: ${num(sum.score)}`, {
        size: 28,
        color: INK,
        stroke: false,
      }),
    );
    y += 56;
    if (sum.promoted)
      panel.add(
        label(this, 0, y, t('goti.promoted', { rank: sum.rankAfter.name }), {
          size: 32,
          color: '#E0A82E',
        }),
      );
    const by = ph / 2 - 70;
    panel.add(
      makeButton(
        this,
        -140,
        by,
        t('common.playAgain'),
        () => goto(this, 'Game', { tokens: this.tokensN }),
        {
          width: 270,
          height: 92,
          fontSize: 32,
        },
      ),
    );
    panel.add(
      makeButton(this, 140, by, t('common.home'), () => goto(this, 'Menu'), {
        width: 250,
        height: 92,
        style: 'secondary',
        fontSize: 32,
      }),
    );
    popIn(this, panel);
  }
}

const INK_N = 0x1d2b53;
function key(color: number, token: number) {
  return `${color}:${token}`;
}
